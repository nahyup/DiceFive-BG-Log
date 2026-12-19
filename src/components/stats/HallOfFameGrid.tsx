import { Flame, CalendarCheck2, BrainCircuit, Users, Swords, Crown } from 'lucide-react';
import type { HallOfFameRecords } from '../../lib/statsUtils';

interface HallOfFameGridProps {
  records: HallOfFameRecords;
  onSelectGame: (gameId: string) => void;
  onSelectPlayer: (playerId: string) => void;
}

export function HallOfFameGrid({ records, onSelectGame, onSelectPlayer }: HallOfFameGridProps) {
  const items = [
    records.mostPlayedGame && {
      key: 'most-played',
      label: 'Most Played Game',
      value: records.mostPlayedGame.game.title,
      sub: `${records.mostPlayedGame.plays} plays · ~${records.mostPlayedGame.hours}h`,
      icon: Crown,
      accent: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border-amber-200/70 dark:border-amber-800/50',
      onClick: () => onSelectGame(records.mostPlayedGame!.game.id),
    },
    records.longestStreak && {
      key: 'streak',
      label: 'Longest Win Streak',
      value: `${records.longestStreak.player.name} (${records.longestStreak.streak}W)`,
      sub: `${records.longestStreak.streak} consecutive victories`,
      icon: Flame,
      accent: 'text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-900/20 border-orange-200/70 dark:border-orange-800/50',
      onClick: () => onSelectPlayer(records.longestStreak!.player.id),
    },
    records.busiestDay && {
      key: 'busiest-day',
      label: 'Marathon Gaming Day',
      value: `${records.busiestDay.count} sessions`,
      sub: `${records.busiestDay.date} · ${records.busiestDay.games.slice(0, 2).join(', ')}${records.busiestDay.games.length > 2 ? '…' : ''}`,
      icon: CalendarCheck2,
      accent: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200/70 dark:border-emerald-800/50',
    },
    records.heaviestPlayed && {
      key: 'heaviest',
      label: 'Heaviest Game Played',
      value: records.heaviestPlayed.game.title,
      sub: `Weight ${records.heaviestPlayed.game.weight.toFixed(2)} · ${records.heaviestPlayed.plays} plays`,
      icon: BrainCircuit,
      accent: 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/20 border-indigo-200/70 dark:border-indigo-800/50',
      onClick: () => onSelectGame(records.heaviestPlayed!.game.id),
    },
    records.topRivalry && {
      key: 'rivalry',
      label: 'Top Rivalry',
      value: `${records.topRivalry.playerA.name} vs ${records.topRivalry.playerB.name}`,
      sub: `${records.topRivalry.games} matches (${records.topRivalry.winsA}–${records.topRivalry.winsB})`,
      icon: Swords,
      accent: 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-900/20 border-rose-200/70 dark:border-rose-800/50',
      onClick: () => onSelectPlayer(records.topRivalry!.playerA.id),
    },
    records.biggestTable && {
      key: 'biggest-table',
      label: 'Biggest Table',
      value: `${records.biggestTable.playerCount} Players`,
      sub: `${records.biggestTable.gameTitle} · ${records.biggestTable.date}`,
      icon: Users,
      accent: 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-900/20 border-sky-200/70 dark:border-sky-800/50',
    },
  ].filter(Boolean) as Array<{
    key: string;
    label: string;
    value: string;
    sub: string;
    icon: typeof Crown;
    accent: string;
    onClick?: () => void;
  }>;

  if (items.length === 0) return null;

  return (
    <div>
      <div className="flex items-center gap-2 mb-4">
        <Crown className="text-amber-500" size={22} />
        <h3 className="text-xl font-bold font-display">Hall of Fame &amp; Records</h3>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.key}
              onClick={item.onClick}
              className={`card p-4 flex items-start gap-3.5 ${
                item.onClick ? 'cursor-pointer hover:border-primary-300 dark:hover:border-primary-700' : ''
              }`}
            >
              <div className={`p-2.5 rounded-xl border shrink-0 ${item.accent}`}>
                <Icon size={20} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-surface-400">{item.label}</p>
                <p className="text-base font-bold text-surface-900 dark:text-white truncate mt-0.5" title={item.value}>
                  {item.value}
                </p>
                <p className="text-xs text-surface-500 truncate mt-0.5" title={item.sub}>
                  {item.sub}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
