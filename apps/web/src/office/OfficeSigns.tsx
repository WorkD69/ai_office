import { Fragment, useMemo, type CSSProperties, type PointerEvent } from 'react';
import type { Agent } from '@ai-office/protocol';
import { serviceView } from './agentView';
import type { OfficeLayout } from './layout';
import type { SceneLabels } from './renderer';
import { roomTheme } from './rooms';
import { signBoxes, signFit, splitNameTail, type Box, type SignKind } from './signs';

interface Props {
  layout: OfficeLayout;
  /** CSS pixels per art pixel the canvas is shown at. */
  cssPerArt: number;
  agents: readonly Agent[];
  labels: SceneLabels;
  /** A plate is a button for its own agent (a tap never falls through to a neighbour). */
  onSelect: (id: string) => void;
  /** Mouse over a plate: show the same tooltip as over the desk. */
  onHover: (id: string | null, e?: PointerEvent<HTMLElement>) => void;
}

const place = (b: Box): CSSProperties => ({
  left: b.left,
  top: b.top,
  width: b.width,
  height: b.height,
});

/** Class suffix and height of a sign in a row, see `signFit`. */
function fit(kind: SignKind, row: Box): { extra: string; height: number } {
  const { height, compact } = signFit(kind, row.height);
  return { extra: compact ? ' sign--compact' : '', height };
}

/**
 * Room signs and "what is it doing" plates as DOM over the canvas (docs/design.md): crisp
 * Cyrillic, read by screen readers in room order. A plate is a button that opens its own
 * agent's card; room signs and the "up / down" line take no pointer events (a tap there
 * reaches the slot under them, which is their own: no sign grows past its row).
 */
export function OfficeSigns({ layout, cssPerArt, agents, labels, onSelect, onHover }: Props) {
  const { rooms, seats } = useMemo(() => signBoxes(layout, cssPerArt), [layout, cssPerArt]);
  const byId = new Map(agents.map((a) => [a.id, a]));

  return (
    <div className="office-signs">
      {rooms.map((room) => (
        <Fragment key={room.roomId}>
          <div className="sign-row sign-row--room" style={place(room.row)}>
            <span
              className={`sign sign--room${fit('room', room.row).extra}`}
              style={
                {
                  height: fit('room', room.row).height,
                  '--room-accent': roomTheme(room.roomId).accent,
                } as CSSProperties
              }
            >
              <span className="sign__name">{labels.room(room.roomId)}</span>
            </span>
          </div>
          {seats
            .filter((seat) => seat.roomId === room.roomId)
            .map((seat) => {
              const agent = byId.get(seat.agentId);
              if (!agent) return null;
              const { head, tail } = splitNameTail(agent.name, seat.plate.width);
              const service = seat.slot === 'rack' ? serviceView(agent.status, 0, true) : null;
              const tone = service ? service.state : agent.status;
              const statusText = service
                ? labels.service(service.state)
                : labels.status(agent.status);
              return (
                <Fragment key={seat.agentId}>
                  {service && seat.state && (
                    <div className="sign-row" style={place(seat.state)} aria-hidden="true">
                      <span
                        className={`sign sign--state sign--${service.state}${fit('state', seat.state).extra}`}
                        style={{ height: fit('state', seat.state).height }}
                      >
                        {statusText}
                      </span>
                    </div>
                  )}
                  <div className="sign-row" style={place(seat.plate)}>
                    <button
                      type="button"
                      className={`sign sign--plate sign--${tone}${fit('plate', seat.plate).extra}`}
                      style={{ height: fit('plate', seat.plate).height }}
                      onClick={() => onSelect(agent.id)}
                      onPointerMove={(e) => {
                        if (e.pointerType === 'mouse') onHover(agent.id, e);
                      }}
                      onPointerLeave={() => onHover(null)}
                    >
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
                    </button>
                  </div>
                </Fragment>
              );
            })}
        </Fragment>
      ))}
    </div>
  );
}
