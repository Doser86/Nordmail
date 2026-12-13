import { tl } from '../i18n';
import { Download, X, Loader2 } from 'lucide-react';

export interface UpdateInfo { version: string; current: string; notes: string; page: string; file: { name: string; url: string; size: number } | null }

interface Props {
  info: UpdateInfo;
  progress: number | null;
  onInstall: () => void;
  onLater: () => void;
  onSkip: () => void;
}

/** Varsel om ny versjon, nederst til høyre. */
export function UpdateBanner({ info, progress, onInstall, onLater, onSkip }: Props) {
  const busy = progress !== null;
  return (
    <div className="update-banner" role="status">
      <div className="ub-head">
        <Download size={18} />
        <b>{tl("ViddeMail {0} er klar", info.version)}</b>
        {!busy && <button className="icon-btn small" title={tl("Senere")} onClick={onLater}><X size={15} /></button>}
      </div>
      <div className="ub-sub">{tl("Du har versjon {0}.", info.current)}</div>
      {busy ? (
        <div className="ub-progress"><div style={{ width: `${Math.round(progress * 100)}%` }} /><span>{tl("Laster ned … {0} %", Math.round(progress * 100))}</span></div>
      ) : (
        <div className="ub-actions">
          <button className="tb-btn tb-primary" onClick={onInstall}>{busy ? <Loader2 size={15} className="spin" /> : <Download size={15} />} {tl("Last ned og installer")}</button>
          <button className="link-btn" onClick={onSkip}>{tl("Hopp over denne versjonen")}</button>
        </div>
      )}
    </div>
  );
}
