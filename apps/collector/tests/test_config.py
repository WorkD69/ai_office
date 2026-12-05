from __future__ import annotations

import json
from pathlib import Path

import pytest

from ai_office_collector.config import (
    ConfigError,
    HermesSource,
    SystemdSource,
    load_config,
    parse_config,
)

EXAMPLE = Path(__file__).resolve().parents[1] / "config.example.toml"
FIXTURES = Path(__file__).resolve().parents[3] / "packages" / "protocol" / "test" / "fixtures"
#: Chat link and description cases shared with the zod schema tests (packages/protocol).
CHAT_URLS = json.loads((FIXTURES / "chat-urls.json").read_text(encoding="utf-8"))
PLAIN_TEXT = json.loads((FIXTURES / "plain-text.json").read_text(encoding="utf-8"))


def base(**agent):
    entry = {"id": "a", "name": "A", "room": "hq", "source": "systemd", "units": ["x.service"]}
    entry.update(agent)
    return {"collector": {"hermes_home": "/data"}, "agents": [entry]}


def test_example_config_is_valid():
    cfg = load_config(EXAMPLE)
    assert [a.id for a in cfg.agents][:2] == ["coordinator", "scout"]
    coord = cfg.agents[0].source
    assert isinstance(coord, HermesSource)
    assert coord.platform == "telegram" and coord.exclude_sources == ("tool",)
    scout = cfg.agents[1].source
    assert isinstance(scout, HermesSource) and scout.platform == "scout:telegram"
    assert cfg.agents[1].chat_url == "https://t.me/example_scout_bot"
    assert "trading-signals.service" in cfg.all_units()
    assert len(cfg.all_units()) == len(set(cfg.all_units()))


def test_defaults():
    cfg = parse_config(base())
    assert cfg.settings.interval_seconds == 5.0
    assert cfg.settings.output == Path("/run/agent-office/snapshot.json")
    assert cfg.settings.quota_file is None
    assert isinstance(cfg.agents[0].source, SystemdSource)


@pytest.mark.parametrize(
    ("raw", "message"),
    [
        ({"agents": []}, "[collector] table is required"),
        ({"collector": {"hermes_home": "/d"}}, "at least one [[agents]]"),
        (base(id="Bad Id"), "agents[0].id must match"),
        (base(room="Room 1"), "agents[0].room must match"),
        (base(name="x" * 41), "longer than 40"),
        (base(kind="robot"), "kind must be one of"),
        (base(source="docker"), "source must be 'hermes' or 'systemd'"),
        (base(units=[]), "units must be a non-empty list"),
        (base(units=["x; rm -rf /"]), "invalid systemd unit name"),
        (base(source="hermes", profile="../etc"), "profile has invalid characters"),
        (base(summary="x" * 121), "summary is longer than 120"),
        (base(summary=5), "summary must be a string"),
        (base(project="p" * 49), "project is longer than 48"),
        (base(chat_url="https://example.com/some_bot"), "chat_url must be https://t.me/"),
        (base(chat_url="http://t.me/example_bot"), "chat_url must be https://t.me/"),
        (base(chat_url="https://t.me.evil.example/x_bot"), "chat_url must be https://t.me/"),
        (base(chat_url="javascript:alert(1)"), "chat_url must be https://t.me/"),
        (base(chat_url="https://user@t.me/example_bot"), "chat_url must be https://t.me/"),
        (base(chat_url="https://t.me@evil.example/x_bot"), "chat_url must be https://t.me/"),
        (base(chat_url="https://t.me/" + "b" * 200), "chat_url must be https://t.me/"),
        (base(chat_url=["https://t.me/example_bot"]), "chat_url must be https://t.me/"),
        (base(summary="rtl " + chr(0x202E) + "trick"), "summary must be plain text"),
        (base(summary="bell\x07"), "summary must be plain text"),
        (
            {"collector": {"hermes_home": "/d", "interval_seconds": 0}, "agents": [{}]},
            "interval_seconds must be a positive number",
        ),
    ],
)
def test_config_errors(raw, message):
    with pytest.raises(ConfigError, match=None) as exc:
        parse_config(raw)
    assert message in str(exc.value)


def test_description_and_chat_link_come_from_the_manual_config():
    cfg = parse_config(
        base(
            summary="  Finds internships,\n once a day ",
            chat_url="https://t.me/example_hunter_bot",
            project="example-project",
        )
    )
    agent = cfg.agents[0]
    assert agent.summary == "Finds internships, once a day"
    assert agent.chat_url == "https://t.me/example_hunter_bot"
    assert agent.project == "example-project"


def test_description_and_chat_link_are_optional():
    agent = parse_config(base()).agents[0]
    assert (agent.summary, agent.chat_url, agent.project) == (None, None, None)


def test_duplicate_ids():
    raw = base()
    raw["agents"].append(dict(raw["agents"][0]))
    with pytest.raises(ConfigError, match="duplicate agent id"):
        parse_config(raw)


def test_missing_and_invalid_files(tmp_path):
    with pytest.raises(ConfigError, match="not found"):
        load_config(tmp_path / "nope.toml")
    bad = tmp_path / "bad.toml"
    bad.write_text("[collector\n", encoding="utf-8")
    with pytest.raises(ConfigError, match="invalid TOML"):
        load_config(bad)


@pytest.mark.parametrize("url", CHAT_URLS["valid"])
def test_shared_valid_chat_urls(url):
    assert parse_config(base(chat_url=url)).agents[0].chat_url == url


@pytest.mark.parametrize("url", CHAT_URLS["invalid"])
def test_shared_invalid_chat_urls(url):
    with pytest.raises(ConfigError, match="chat_url must be"):
        parse_config(base(chat_url=url))


@pytest.mark.parametrize("text", PLAIN_TEXT["valid"])
def test_shared_valid_descriptions(text):
    assert parse_config(base(summary=text)).agents[0].summary == text


@pytest.mark.parametrize(("text", "line"), PLAIN_TEXT["normalized"])
def test_shared_descriptions_with_line_breaks_become_one_line(text, line):
    assert parse_config(base(summary=text)).agents[0].summary == line


@pytest.mark.parametrize("text", PLAIN_TEXT["invalid"])
def test_shared_invalid_descriptions_are_a_config_error(text):
    # Never cleaned up silently: the owner sees what is wrong when the collector starts.
    with pytest.raises(ConfigError, match="summary must be plain text"):
        parse_config(base(summary=text))


def test_emoji_built_with_a_joiner_is_a_valid_description():
    text = "Помогает писать код " + "\U0001f469\u200d\U0001f4bb"
    assert parse_config(base(summary=text)).agents[0].summary == text


@pytest.mark.parametrize(
    "text",
    [
        "Answers in @example_channel",
        "Mail me at owner@example.com",
        "Call +7 912 345-67-89",
        "token=abcdefabcdefabcdef",
        "Chat 123456789",
    ],
)
def test_description_is_never_redacted_silently(text):
    with pytest.raises(ConfigError, match=r"agents\[0\]\.summary of agent 'a' looks like"):
        parse_config(base(summary=text))


def test_synthetic_config_file_with_card_fields(tmp_path):
    """A whole TOML file, as the owner writes it on the server (synthetic names only)."""
    path = tmp_path / "collector.toml"
    path.write_text(
        "\n".join(
            [
                "[collector]",
                'hermes_home = "/run/ai-office-input"',
                "",
                "[[agents]]",
                'id = "scout"',
                'name = "Scout"',
                'room = "opportunities"',
                'source = "hermes"',
                'profile = "scout"',
                'summary = "Ищет стажировки и вакансии, раз в день"',
                'chat_url = "https://t.me/example_scout_bot"',
                "",
                "[[agents]]",
                'id = "bot"',
                'name = "Bot"',
                'room = "community"',
                'kind = "worker"',
                'source = "systemd"',
                'units = ["bot.service"]',
                "",
            ]
        ),
        encoding="utf-8",
        newline="\n",
    )
    scout, bot = load_config(path).agents
    assert scout.summary == "Ищет стажировки и вакансии, раз в день"
    assert scout.chat_url == "https://t.me/example_scout_bot"
    assert (bot.summary, bot.chat_url) == (None, None)

    for bad in (
        "https://evil.example/scout_bot",
        "http://t.me/example_scout_bot",
        "javascript:alert(1)",
        "https://t.me.evil.com/example_scout_bot",
        "https://user:pw@t.me/example_scout_bot",
        "https://t.me/" + "s" * 300,
    ):
        text = path.read_text(encoding="utf-8").replace("https://t.me/example_scout_bot", bad)
        path.write_text(text, encoding="utf-8", newline="\n")
        with pytest.raises(ConfigError, match=r"agents\[0\]\.chat_url must be https://t\.me/"):
            load_config(path)
        path.write_text(
            text.replace(bad, "https://t.me/example_scout_bot"), encoding="utf-8", newline="\n"
        )


# Zod's .max() counts UTF-16 code units; an emoji outside the BMP is two of them.
EMOJI = "\U0001f642"


def test_lengths_are_counted_in_utf16_units_like_zod():
    agent = parse_config(base(summary=EMOJI * 60, project=EMOJI * 24)).agents[0]
    assert (agent.summary, agent.project) == (EMOJI * 60, EMOJI * 24)
    with pytest.raises(ConfigError, match="summary is longer than 120"):
        parse_config(base(summary=EMOJI * 61))
    with pytest.raises(ConfigError, match="project is longer than 48"):
        parse_config(base(project=EMOJI * 25))
