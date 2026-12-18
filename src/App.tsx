import { useEffect, useRef, useState } from 'react';
import { PhaserGame } from './game/PhaserGame';
import { bus, setUiBlocking, type BusEvents } from './game/events';
import { useGame } from './store/store';
import { Hud, SATCHEL_KEYS, SpeechLine, type Satchel } from './ui/Hud';
import { StudyPanel } from './ui/StudyPanel';
import { FocusCard } from './ui/FocusCard';
import { RewardCard } from './ui/RewardCard';
import { BreakCard } from './ui/BreakCard';
import { Journal } from './ui/Journal';
import { LookPanel } from './ui/LookPanel';
import { MapPanel } from './ui/MapPanel';
import { TownMapPanel } from './ui/TownMapPanel';
import { ShopPanel } from './ui/ShopPanel';
import { DecorBar } from './ui/DecorBar';
import { ChatBox } from './ui/ChatBox';
import { FriendsPanel } from './ui/FriendsPanel';
import { TownChatPanel } from './ui/TownChatPanel';
import { HouseBar } from './ui/HouseBar';
import { CommunityPanel } from './ui/CommunityPanel';
import { TownPanel } from './ui/TownPanel';
import { KnockCard, LiveNotes, MailPanel, NoticePanel, useGroupReminders } from './ui/TownSocial';
import { townsEnabled } from './net/town';
import { LibraryCard } from './ui/LibraryCard';
import { CafeMenu } from './ui/CafeMenu';
import { GardenCrate, GardenSign, useGardenSound } from './ui/GardenPanels';
import { FreePlotSign, Mistwood } from './ui/AroundTown';
import { StarSky } from './ui/StarSky';
import { CampfireBar, CampfireCall, CampfireSign, FireBreak, FireLitNotes, NightKeeper } from './ui/Campfire';
import { sound } from './ui/sound';
import { FirstVisit } from './ui/FirstVisit';

type Panel = 'study' | 'journal' | 'look' | 'map' | 'shop' | 'town' | 'friends' | 'townchat' | 'community' | 'notices' | 'mail' | 'libcard' | 'menu' | 'gsign' | 'gcrate' | 'freeplot' | 'mistwood' | 'campfire' | 'firebreak' | 'sky' | null;

export function App() {
  useGroupReminders();
  const [panel, setPanel] = useState<Panel>(null);
  const [board, setBoard] = useState<'crier' | 'rally' | 'pinwall'>('crier');
  const [scene, setScene] = useState<BusEvents['scene']>('island');
  // The Study Garden is part of the town: its sounds play while you are in it.
  const [inGarden, setInGarden] = useState(false);
  useEffect(() => bus.on('in-garden', setInGarden), []);
  useGardenSound(inGarden && scene === 'island');
  const [chatting, setChatting] = useState(false);
  const [emoting, setEmoting] = useState(false);
  /** The mailbox open: '' mine, or the household I'm writing to. */
  const [mailTo, setMailTo] = useState('');
  const [freePlot, setFreePlot] = useState(0);
  const [skyWhich, setSkyWhich] = useState<'tonight' | 'last'>('tonight');
  const hasOutcome = useGame((s) => !!s.lastOutcome);
  const focusing = useGame((s) => !!s.active);

  useEffect(() => {
    const offStudy = bus.on('open-study', () => setPanel('study'));
    const offJournal = bus.on('open-journal', () => setPanel('journal'));
    const offLook = bus.on('open-look', () => setPanel('look'));
    const offShop = bus.on('open-shop', () => setPanel('shop'));
    const offTown = bus.on('open-town', () => setPanel('town'));
    const offTownChat = bus.on('open-town-chat', () => setPanel('townchat'));
    const offCommunity = bus.on('open-community', () => setPanel('community'));
    const offScene = bus.on('scene', setScene);
    const offNotices = bus.on('open-notices', (k) => {
      setBoard(k || 'crier');
      setPanel('notices');
    });
    const offCard = bus.on('open-library-card', () => setPanel('libcard'));
    const offMenu = bus.on('open-cafe-menu', () => setPanel('menu'));
    const offSign = bus.on('open-garden-sign', () => setPanel('gsign'));
    const offCrate = bus.on('open-garden-crate', () => setPanel('gcrate'));
    const offMist = bus.on('open-mistwood', () => setPanel('mistwood'));
    const offFire = bus.on('open-campfire', () => setPanel('campfire'));
    const offBreak = bus.on('open-fire-break', () => setPanel('firebreak'));
    const offSky = bus.on('open-sky', (w) => {
      setSkyWhich(w);
      setPanel('sky');
    });
    const offPlot = bus.on('open-free-plot', (n) => {
      setFreePlot(n);
      setPanel('freeplot');
    });
    // The café's door bell.
    const offBell = bus.on('scene', (s) => s === 'cafe' && sound.click());
    const offMail = bus.on('open-mail', (hh) => {
      setMailTo(hh);
      setPanel('mail');
    });
    // M opens and closes the map, T opens the chat line (not while typing).
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'm' || e.key === 'M') setPanel((p) => (p === 'map' ? null : p === null ? 'map' : p));
      const pick = SATCHEL_KEYS[e.key.toLowerCase()];
      if (pick && pick !== 'map') {
        setPanel((p) => {
          if (p === null) setTimeout(() => satchelRef.current(pick, true), 0);
          return p;
        });
      }
      if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        setPanel((p) => {
          if (p === null) setChatting(true);
          return p;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      offStudy();
      offJournal();
      offLook();
      offShop();
      offTown();
      offTownChat();
      offCommunity();
      offScene();
      offNotices();
      offCard();
      offMenu();
      offSign();
      offMist();
      offFire();
      offBreak();
      offSky();
      offPlot();
      offCrate();
      offBell();
      offMail();
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    setUiBlocking(panel !== null || hasOutcome || chatting || emoting);
  }, [panel, hasOutcome, chatting, emoting]);

  /** The satchel: a button or its key. Keys only open things (except during a session, when only reactions work). */
  const onSatchel = (s: Satchel, byKey = false) => {
    if (focusing && byKey) return;
    if (s === 'study') setPanel('study');
    else if (s === 'map') setPanel('map');
    else if (s === 'journal') setPanel('journal');
    else if (s === 'bag') setPanel('shop');
    else if (s === 'friends') townsEnabled && setPanel('friends');
    else if (s === 'emote') setEmoting((x) => !x);
    else if (s === 'decorate' && scene === 'house') setPanel('shop');
  };
  const satchelRef = useRef(onSatchel);
  satchelRef.current = onSatchel;

  useEffect(() => {
    if (focusing && panel === 'study') setPanel(null);
  }, [focusing, panel]);

  return (
    <div className="app" data-place={scene}>
      <PhaserGame />
      {townsEnabled && scene === 'house' && <HouseBar />}
      <Hud scene={scene} onPick={(s) => onSatchel(s)} onLook={() => setPanel('look')} onChat={() => setChatting(true)} emoting={emoting && !panel} onEmoteClose={() => setEmoting(false)} />
      <FocusCard />
      <BreakCard />
      <SpeechLine />
      <FirstVisit blocked={panel !== null} onLook={() => setPanel('look')} />
      {panel === 'study' && !focusing && <StudyPanel where={scene} onClose={() => setPanel(null)} />}
      {panel === 'journal' && <Journal onClose={() => setPanel(null)} />}
      {panel === 'look' && <LookPanel onClose={() => setPanel(null)} />}
      {panel === 'map' && (townsEnabled ? <TownMapPanel onClose={() => setPanel(null)} /> : <MapPanel onClose={() => setPanel(null)} />)}
      {panel === 'shop' && <ShopPanel onClose={() => setPanel(null)} />}
      {panel === 'town' && <TownPanel onClose={() => setPanel(null)} />}
      {panel === 'friends' && <FriendsPanel onClose={() => setPanel(null)} />}
      {panel === 'townchat' && <TownChatPanel onClose={() => setPanel(null)} />}
      {panel === 'community' && <CommunityPanel onClose={() => setPanel(null)} />}
      {panel === 'notices' && <NoticePanel kind={board} onClose={() => setPanel(null)} />}
      {panel === 'libcard' && <LibraryCard onClose={() => setPanel(null)} />}
      {panel === 'menu' && <CafeMenu onClose={() => setPanel(null)} />}
      {panel === 'gsign' && <GardenSign onClose={() => setPanel(null)} />}
      {panel === 'freeplot' && <FreePlotSign n={freePlot} onClose={() => setPanel(null)} />}
      {panel === 'mistwood' && <Mistwood onClose={() => setPanel(null)} />}
      {panel === 'campfire' && <CampfireSign onClose={() => setPanel(null)} />}
      {panel === 'firebreak' && <FireBreak onClose={() => setPanel(null)} />}
      {panel === 'sky' && <StarSky which={skyWhich} onClose={() => setPanel(null)} />}
      {panel === 'gcrate' && <GardenCrate onClose={() => setPanel(null)} />}
      {panel === 'mail' && <MailPanel hh={mailTo} onClose={() => setPanel(null)} />}
      {townsEnabled && !panel && <KnockCard />}
      {townsEnabled && <LiveNotes />}
      {townsEnabled && !panel && <CampfireCall />}
      {townsEnabled && <CampfireBar />}
      {townsEnabled && <NightKeeper />}
      {townsEnabled && <FireLitNotes />}
      <DecorBar hidden={!!panel} onShop={() => setPanel('shop')} />
      {!panel && <RewardCard />}
      {chatting && !panel && <ChatBox onClose={() => setChatting(false)} />}
    </div>
  );
}
