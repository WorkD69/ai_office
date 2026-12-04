import { Fragment, useMemo, type CSSProperties } from 'react';
import type { Agent } from '@ai-office/protocol';
import { serviceView } from './agentView';
import type { OfficeLayout } from './layout';
import type { SceneLabels } from './renderer';
import { roomTheme } from './rooms';
import { signBoxes, splitNameTail, type Box } from './signs';

interface Props {
  layout: OfficeLayout;
  /** CSS pixels per art pixel the canvas is shown at. */
  cssPerArt: number;
  agents: readonly Agent[];
  labels: SceneLabels;
}

const place = (b: Box): CSSProperties => ({
  left: b.left,
  top: b.top,
  width: b.width,
  height: b.height,
});

/**
 * Room signs and "what is it doing" plates as DOM over the canvas (docs/design.md): crisp
 * Cyrillic, read by screen readers in room order. They never take pointer events, so a tap
 * still reaches the desk under them and opens the card.
 */
export function OfficeSigns({ layout, cssPerArt, agents, labels }: Props) {
  const { rooms, seats } = useMemo(() => signBoxes(layout, cssPerArt), [layout, cssPerArt]);
  const byId = new Map(agents.map((a) => [a.id, a]));

  return (
    <div className="office-signs">
      {rooms.map((room) => (
        <Fragment key={room.roomId}>
          <div className="sign-row sign-row--room" style={place(room.row)}>
            <span
              className="sign sign--room"
              style={{ '--room-accent': roomTheme(room.roomId).accent } as CSSProperties}
            >
              <span className="sign__name">{labels.room(room.roomId)}</span>
            </span>
          </div>
          {seats
            .filter((seat) => seat.roomId === room.roomId)
            .map((seat) => {
              const agent = byId.get(seat.agentId);
              if (!agent) return null;
              const { head, tail } = splitNameTail(agent.name);
              const service = seat.slot === 'rack' ? serviceView(agent.status, 0, true) : null;
              const tone = service ? service.state : agent.status;
              const statusText = service
                ? labels.service(service.state)
                : labels.status(agent.status);
              return (
                <Fragment key={seat.agentId}>
                  {service && seat.state && (
                    <div className="sign-row" style={place(seat.state)} aria-hidden="true">
                      <span className={`sign sign--state sign--${service.state}`}>
                        {statusText}
                      </span>
                    </div>
                  )}
                  <div className="sign-row" style={place(seat.plate)}>
                    <span className={`sign sign--plate sign--${tone}`}>
                      <span className="sign__dot" aria-hidden="true" />
                      <span className="sign__name">{head}</span>
                      {tail && (
                        <span className="sign__tail">
                          {/* Flex drops spaces between items; screen readers still need one. */}
                          <span className="visually-hidden"> </span>
                          {tail}
                        </span>
                      )}
                      <span className="visually-hidden">{`: ${statusText}`}</span>
                    </span>
                  </div>
                </Fragment>
              );
            })}
        </Fragment>
      ))}
    </div>
  );
}
