import { useState } from 'react';
import { isMuted, setMuted, sounds } from '../lib/audio';
import { isMusicOn, setMusicOn } from '../lib/music';
import { useGame } from '../lib/store';
import { useNet } from '../net/session';
import { Button } from './ui';

function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="switch" onClick={() => onChange(!on)}>
      <span>{label}</span>
      <i aria-hidden="true" />
    </button>
  );
}

/** Música y efectos por separado. Se recuerdan en este móvil. */
export function SoundSettings() {
  const s = useGame();
  const net = useNet();
  const [music, setMusic] = useState(isMusicOn);
  const [effects, setEffects] = useState(!isMuted());
  const host = net?.role === 'client' ? s.players.find((p) => p.id === s.hostId)?.name : undefined;
  const change = (on: boolean) => {
    setMuted(!on);
    setEffects(on);
  };
  return (
    <div className="sound">
      {host ? (
        <p>La música suena solo en el móvil de {host}, para que no se mezcle.</p>
      ) : (
        <Switch label="Música de ambiente" on={music} onChange={(on) => { setMusicOn(on); setMusic(on); }} />
      )}
      <Switch label="Efectos y alarma" on={effects} onChange={change} />
      <Button kind="quiet" onClick={() => { change(true); sounds.test(); }}>Probar la alarma</Button>
    </div>
  );
}
