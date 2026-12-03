import { useEffect, useState } from 'react';
import { PhaserGame } from './game/PhaserGame';
import { bus, setUiBlocking } from './game/events';
import { useGame } from './store/store';
import { Hud, SpeechLine } from './ui/Hud';
import { StudyPanel } from './ui/StudyPanel';
import { FocusCard } from './ui/FocusCard';
import { RewardCard } from './ui/RewardCard';
import { Journal } from './ui/Journal';
import { LookPanel } from './ui/LookPanel';
import { MapPanel } from './ui/MapPanel';
import { ShopPanel } from './ui/ShopPanel';
import { DecorBar } from './ui/DecorBar';

type Panel = 'study' | 'journal' | 'look' | 'map' | 'shop' | null;

export function App() {
  const [panel, setPanel] = useState<Panel>(null);
  const [scene, setScene] = useState<'island' | 'library' | 'house'>('island');
  const hasOutcome = useGame((s) => !!s.lastOutcome);
  const focusing = useGame((s) => !!s.active);

  useEffect(() => {
    const offStudy = bus.on('open-study', () => setPanel('study'));
    const offJournal = bus.on('open-journal', () => setPanel('journal'));
    const offLook = bus.on('open-look', () => setPanel('look'));
    const offShop = bus.on('open-shop', () => setPanel('shop'));
    const offScene = bus.on('scene', setScene);
    // M opens and closes the island map (not while typing).
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (e.key !== 'm' && e.key !== 'M') return;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return;
      setPanel((p) => (p === 'map' ? null : p === null ? 'map' : p));
    };
    window.addEventListener('keydown', onKey);
    return () => {
      offStudy();
      offJournal();
      offLook();
      offShop();
      offScene();
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    setUiBlocking(panel !== null || hasOutcome);
  }, [panel, hasOutcome]);

  useEffect(() => {
    if (focusing && panel === 'study') setPanel(null);
  }, [focusing, panel]);

  return (
    <div className="app">
      <PhaserGame />
      <Hud onStudy={() => setPanel('study')} onJournal={() => setPanel('journal')} onLook={() => setPanel('look')} onMap={() => setPanel('map')} onDecorate={scene === 'house' ? () => setPanel('shop') : undefined} />
      <FocusCard />
      <SpeechLine />
      {panel === 'study' && !focusing && <StudyPanel onClose={() => setPanel(null)} />}
      {panel === 'journal' && <Journal onClose={() => setPanel(null)} />}
      {panel === 'look' && <LookPanel onClose={() => setPanel(null)} />}
      {panel === 'map' && <MapPanel onClose={() => setPanel(null)} />}
      {panel === 'shop' && <ShopPanel onClose={() => setPanel(null)} />}
      <DecorBar hidden={!!panel} onShop={() => setPanel('shop')} />
      {!panel && <RewardCard />}
    </div>
  );
}
