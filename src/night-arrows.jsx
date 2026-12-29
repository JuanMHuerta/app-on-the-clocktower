import { useId, useLayoutEffect, useRef, useState } from 'react';

export function nightLinks(actor, targets, redirect) {
  return [...new Set(targets)].map(to => ({ from: actor, to })).concat(
    targets[0] && redirect ? [{ from: targets[0], to: redirect, redirected: true }] : [],
  );
}

function arrowPath(from, to, center, sameSeat) {
  if (sameSeat) {
    // An Imp can choose itself. Draw the loop on the inside of the table.
    const length = Math.hypot(center.x - from.x, center.y - from.y) || 1;
    const x = (center.x - from.x) / length;
    const y = (center.y - from.y) / length;
    const point = (depth, side) => [from.x + x * depth - y * side, from.y + y * depth + x * side].join(' ');
    const radius = from.radius;
    return `M ${point(radius, -9)} C ${point(radius + 40, -35)} ${point(radius + 40, 35)} ${point(radius + 2, 9)}`;
  }
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 12) return null;
  const ux = dx / distance, uy = dy / distance;
  const start = Math.min(distance * .36, from.radius);
  const end = Math.min(distance * .37, to.radius);
  const midpoint = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const side = (midpoint.x - center.x) * -uy + (midpoint.y - center.y) * ux < 0 ? -1 : 1;
  const bend = Math.min(distance * .24, 76) * side;
  return `M ${from.x + ux * start} ${from.y + uy * start} Q ${midpoint.x - uy * bend} ${midpoint.y + ux * bend} ${to.x - ux * end} ${to.y - uy * end}`;
}

export function NightArrows({ seats, links, offset, className = 'night-arrows' }) {
  const svg = useRef(null);
  const id = useId();
  const [paths, setPaths] = useState([]);
  useLayoutEffect(() => {
    const circle = svg.current.parentElement;
    const tokens = [...circle.querySelectorAll(':scope > .place .token')];
    function measure() {
      const { left, top, width, height } = circle.getBoundingClientRect();
      const center = { x: width / 2, y: height / 2, radius: Math.min(width * .22, 90) };
      const anchors = new Map(tokens.map((token, i) => {
        const rect = token.getBoundingClientRect();
        return [seats[i].id, { x: rect.left - left + rect.width / 2, y: rect.top - top + rect.height / 2,
          radius: rect.width / 2 + 7 }];
      }));
      setPaths(links.flatMap(link => {
        const from = link.from ? anchors.get(link.from) : center;
        const to = anchors.get(link.to);
        const path = from && to && arrowPath(from, to, center, from === to);
        return path ? [{ ...link, path }] : [];
      }));
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(circle);
    tokens.forEach(token => observer.observe(token.closest('.place')));
    return () => observer.disconnect();
  }, [seats, links, offset]);
  return <svg ref={svg} className={className} aria-hidden="true">
    <defs>
      {['choice', 'redirect'].map(kind => <marker key={kind} id={id + kind}
        markerWidth="11" markerHeight="10" refX="10" refY="5" orient="auto" markerUnits="userSpaceOnUse">
        <path className={kind} d="M 1 1 L 10 5 L 1 9 Z" />
      </marker>)}
    </defs>
    {paths.map(({ from, to, path, redirected }) => {
      const kind = redirected ? 'redirect' : 'choice';
      return <g key={JSON.stringify([from, to, kind])}>
        <path className="arrow-shadow" d={path} />
        <path className={`arrow-line ${kind}`} d={path} markerEnd={`url(#${id + kind})`} />
      </g>;
    })}
  </svg>;
}
