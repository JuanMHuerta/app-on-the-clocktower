import { Bell, BookOpen, Brain, CheckCheck, CircleOff, CirclePlus, Coins, Crown, EyeOff, Fish, FlaskConical,
  Ghost, Hand, HeartPulse, Link2, Lock, MessageSquare, Moon, NotebookPen, Repeat2, Shield, ShieldCheck,
  ShieldOff, Sparkles, Swords, Theater, Vote, Wine, Zap } from 'lucide-react';
import { seatEffects } from './state.js';
import { roleName, ROLES, TEAMS } from './content.js';

const icons = {
  poison: FlaskConical, drunk: Wine, guard: Shield, silenced: ShieldOff, herring: Fish,
  link: Link2, gained: CirclePlus, secret: Lock, feign: HeartPulse, monster: Crown, charged: Zap,
  butler: Hand, witch: Moon, innkeeper_guard: Shield, bone_collector: HeartPulse, bureaucrat: Vote,
  thief: Vote, devils_advocate: ShieldCheck, retained: BookOpen, exorcist: EyeOff, cerenovus: Brain,
  sober: ShieldCheck, double: Repeat2, madness: Brain, tokens: Coins, used: CircleOff, notice: Bell,
  reminder: MessageSquare, note: NotebookPen, believed: Theater, alignment: Swords, ghost: Ghost,
  gainedUsed: CheckCheck,
};

export const ghostLabel = { available: 'Disponible', used: 'Usado', unknown: 'Sin confirmar' };

export function statuses(game, seat) {
  const items = seatEffects(game, seat);
  if (seat.gainedUsed) items.push({ kind: 'gainedUsed', label: 'Habilidad adquirida gastada' });
  if (seat.believed && seat.believed !== seat.role) items.push({ kind: 'believed', label: 'Cree ser ' + roleName(seat.believed) });
  if (seat.role && ROLES[seat.role]?.team !== seat.team) items.push({ kind: 'alignment', label: TEAMS[seat.team] ?? 'Alineación desconocida' });
  if (!seat.alive) items.push({ kind: 'ghost', label: 'Voto fantasma · ' + (ghostLabel[seat.ghost] ?? 'Sin confirmar') });
  if (seat.reminders?.length) items.push({ kind: 'reminder', label: seat.reminders.join(' · ') });
  if (seat.notes) items.push({ kind: 'note', label: seat.notes });
  return items;
}

export function StatusToken({ item }) {
  const Icon = icons[item.kind] ?? Sparkles;
  return <i className={'status-token ' + item.kind} title={item.label} aria-label={item.label} role="img"><Icon /></i>;
}

export function StatusList({ items }) {
  return <span className="status-list">{items.map((item, i) =>
    <span key={i}><StatusToken item={item}/>{item.label}</span>)}</span>;
}
