import { lazy, Suspense, useState, useCallback, useEffect, useRef } from 'react';
import './styles/theme.css';
import { useGameStore } from './game/store/useGameStore.ts';
import { unlock, startMenuMusic, fadeOutMenuMusic, fadeInMenuMusic } from './game/audio/soundEngine.ts';
import TitleScreen from './ui/TitleScreen.tsx';
import SiteSelector from './ui/SiteSelector.tsx';
import ArrivalCutscene from './ui/ArrivalCutscene.tsx';
import ShelterScreen from './ui/ShelterScreen.tsx';
import LiftRideScreen from './ui/LiftRideScreen.tsx';

const BuildingFloorScreen = lazy(() => import('./ui/BuildingFloorScreen.tsx'));
const ApartmentRoomScreen = lazy(() => import('./ui/ApartmentRoomScreen.tsx'));
import AudioToggle from './ui/AudioToggle.tsx';
import NoticeToasts from './ui/NoticeToasts.tsx';
import { isFloorUnlockedForStage, type BuildingFloorId, type DownstairsFloorId } from './game/data/floors.ts';
import {
  locationForScreen,
  readResumeLocation,
  resolveScreen,
  writeResumeLocation,
  type AppScreen,
} from './game/engine/resumeLocation.ts';
import { isSpotRepaired, readStoredTerraceState } from './game/engine/terraceState.ts';

/** `shelter` is the rooftop (lift stop R); `floor` is one of the apartment floors 1–4; `room` is inside an opened door */
type Screen = AppScreen;

export default function App() {
  const chosenSite = useGameStore((s) => s.chosenSite);
  const reduceMotion = useGameStore((s) => s.reduceMotion);

  /* A refresh lands back where the player was (this tab only — a new visit starts at the Title) */
  const [resumed] = useState(() => {
    const terrace = readStoredTerraceState();
    const loc = readResumeLocation(
      useGameStore.getState().chosenSite,
      (doorId) => isSpotRepaired(terrace, doorId),
    );
    if ((loc.screen === 'floor' || loc.screen === 'room') && !isFloorUnlockedForStage(loc.floor, terrace?.terraceStage ?? 1)) {
      return { screen: 'shelter' as const };
    }
    return loc;
  });
  const [screen, setScreen] = useState<Screen>(resumed.screen);
  /* Where the traveler is in the building, and the lift ride in progress */
  const [floor, setFloor] = useState<DownstairsFloorId>(
    resumed.screen === 'floor' || resumed.screen === 'room' ? resumed.floor : 1,
  );
  /* The opened door the traveler stepped through (inside a room), and the scene revision it was entered under */
  const [roomDoor, setRoomDoor] = useState<string | null>(resumed.screen === 'room' ? resumed.doorId : null);
  const sceneRevision = useGameStore((s) => s.sceneRevision);
  const [roomRevision, setRoomRevision] = useState(sceneRevision);
  const [ride, setRide] = useState<{ from: BuildingFloorId; to: BuildingFloorId }>({ from: 'R', to: 1 });
  const activeScreen = resolveScreen(screen, chosenSite, roomDoor !== null && roomRevision === sceneRevision);

  /* Brief warm-sepia dissolve between major scene switches; holds for shelter until Pixi reveals its backdrop */
  const prevScreenRef = useRef<Screen>(activeScreen);
  const [sepiaTransitionKey, setSepiaTransitionKey] = useState(0);
  const [holdingShelterReveal, setHoldingShelterReveal] = useState(false);

  const releaseShelterReveal = useCallback(() => {
    setHoldingShelterReveal(false);
  }, []);

  useEffect(() => {
    if (prevScreenRef.current !== activeScreen) {
      prevScreenRef.current = activeScreen;
      setSepiaTransitionKey((k) => k + 1);
      setHoldingShelterReveal(activeScreen === 'shelter');
    }
  }, [activeScreen]);

  useEffect(() => {
    if (!holdingShelterReveal) return;
    const safety = setTimeout(() => setHoldingShelterReveal(false), 600);
    return () => clearTimeout(safety);
  }, [holdingShelterReveal]);

  useEffect(() => {
    writeResumeLocation(locationForScreen(activeScreen, floor, ride.to, roomDoor));
  }, [activeScreen, floor, ride.to, roomDoor]);

  /* The menu music only belongs to the Title & shelter selector (a refresh may resume in-game) */
  const onMenuScreenRef = useRef(activeScreen === 'title' || activeScreen === 'site-select');
  useEffect(() => {
    onMenuScreenRef.current = activeScreen === 'title' || activeScreen === 'site-select';
  }, [activeScreen]);

  /* ── Sync reduceMotion preference to root document attribute ── */
  useEffect(() => {
    document.documentElement.dataset.reduceMotion = String(reduceMotion);
  }, [reduceMotion]);

  /* ── Unlock audio on first user interaction ── */
  useEffect(() => {
    function handleFirstInteraction() {
      unlock();
      if (onMenuScreenRef.current) startMenuMusic();
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
    }
    window.addEventListener('pointerdown', handleFirstInteraction);
    window.addEventListener('keydown', handleFirstInteraction);
    return () => {
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
    };
  }, []);

  /* ── Navigation ── */
  const goToSiteSelect = useCallback(() => {
    fadeInMenuMusic();
    setScreen('site-select');
  }, []);

  const goToArrival = useCallback(() => {
    setScreen('arrival');
  }, []);

  const goToShelter = useCallback(() => {
    fadeOutMenuMusic();
    setScreen('shelter');
  }, []);

  const goToTitle = useCallback(() => {
    fadeInMenuMusic();
    setScreen('title');
  }, []);

  /* Ride the old lift from wherever the traveler is (the rooftop day clock rests while away) */
  const rideFrom = useCallback((from: BuildingFloorId, to: BuildingFloorId) => {
    if (from === to) return;
    setRide({ from, to });
    setScreen('ride');
  }, []);

  const arriveFromRide = useCallback(() => {
    if (ride.to === 'R') {
      setScreen('shelter');
    } else {
      setFloor(ride.to);
      setScreen('floor');
    }
  }, [ride.to]);

  /* Step through an opened apartment door, and back out into its hallway */
  const enterRoom = useCallback((doorId: string) => {
    setRoomDoor(doorId);
    setRoomRevision(useGameStore.getState().sceneRevision);
    setScreen('room');
  }, []);

  const leaveRoom = useCallback(() => {
    setRoomDoor(null);
    setScreen('floor');
  }, []);

  const handleContinue = useCallback(() => {
    if (chosenSite) {
      fadeOutMenuMusic();
      setScreen('shelter');
    } else {
      fadeInMenuMusic();
      setScreen('site-select');
    }
  }, [chosenSite]);

  let content: React.ReactNode;
  if (activeScreen === 'title') {
    content = <TitleScreen onStart={goToSiteSelect} onContinue={handleContinue} />;
  } else if (activeScreen === 'site-select') {
    content = <SiteSelector onBack={goToTitle} onChosen={goToArrival} />;
  } else if (activeScreen === 'arrival' && chosenSite) {
    content = (
      <ArrivalCutscene siteId={chosenSite} onComplete={goToShelter} />
    );
  } else if (activeScreen === 'ride') {
    content = (
      <LiftRideScreen
        key={`${ride.from}-${ride.to}`}
        fromFloor={ride.from}
        toFloor={ride.to}
        onArrive={arriveFromRide}
      />
    );
  } else if (activeScreen === 'floor') {
    content = (
      <Suspense fallback={null}>
        <BuildingFloorScreen key={`${floor}-${sceneRevision}`} floor={floor} onRide={(to) => rideFrom(floor, to)} onEnterRoom={enterRoom} />
      </Suspense>
    );
  } else if (activeScreen === 'room' && roomDoor) {
    content = (
      <Suspense fallback={null}>
        <ApartmentRoomScreen key={roomDoor} floor={floor} doorId={roomDoor} onBack={leaveRoom} />
      </Suspense>
    );
  } else {
    content = (
      <ShelterScreen
        onBackToTitle={goToTitle}
        onRide={(to) => rideFrom('R', to)}
        onSceneReady={releaseShelterReveal}
      />
    );
  }

  return (
    <>
      <AudioToggle />
      <NoticeToasts />
      {content}
      {sepiaTransitionKey > 0 && (
        <div
          key={sepiaTransitionKey}
          className={`ows-sepia-dissolve ${holdingShelterReveal ? 'ows-sepia-dissolve--hold' : ''}`}
          aria-hidden="true"
        />
      )}
    </>
  );
}