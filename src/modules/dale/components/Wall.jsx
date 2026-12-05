import React, { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api.js";
import { trophyById } from "../lib/config.js";
import { Modal, Trophy3D, TrophyImg, useThumbs } from "./shared.jsx";

export default function Wall({ refreshKey, onJoin }) {
  const thumbs = useThumbs();
  const [users, setUsers] = useState(null);
  const [error, setError] = useState("");
  const [detail, setDetail] = useState(null);

  const load = useCallback(() => {
    api.wall().then((d) => { setUsers(d.users); setError(""); }).catch((e) => setError(e.message));
  }, []);
  useEffect(() => { load(); }, [load, refreshKey]);

  return (
    <div>
      {error && <p className="dale-error">{error} <button className="dale-link" onClick={load}>Reintentar</button></p>}
      {!error && users === null && <div className="dale-wall-grid">{[0, 1, 2].map((i) => <div key={i} className="dale-person dale-skel" />)}</div>}
      {users && users.length === 0 && (
        <div className="dale-empty">
          <img src="/assets/dale/pinata.png" alt="" width="110" height="110" />
          <p>El muro está esperando su primera estrella. Completa un propósito y publícalo para aparecer aquí.</p>
          <button className="dale-btn dale-btn-pink" onClick={onJoin}>Registrar mis propósitos</button>
        </div>
      )}
      {users && users.length > 0 && (
        <ul className="dale-wall-grid">
          {users.map((u) => (
            <li key={u.sub} className={`dale-person ${u.allDone ? "is-champ" : ""}`}>
              {u.allDone && <span className="dale-crown" title="Cumplió todos sus propósitos">👑 Devuberto de la suerte</span>}
              <h3 className="Fredoka">{u.name}</h3>
              <p className="dale-meta">{u.done} de {u.total} propósitos cumplidos</p>
              <div className="dale-badges">
                {u.allDone && <TrophyImg id="devuberto" thumbs={thumbs} size={64} className="dale-badge-champ" />}
                {u.goals.map((g) => (
                  <button key={g.id} className="dale-badge" onClick={() => setDetail({ user: u, goal: g })} aria-label={`${g.title} — ${trophyById(g.trophy).label}`} title={g.title}>
                    <TrophyImg id={g.trophy} thumbs={thumbs} size={64} />
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
      {detail && <WallDetail {...detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

function WallDetail({ user, goal, onClose }) {
  const [photo, setPhoto] = useState(null);
  useEffect(() => {
    if (!goal.hasPhoto) return;
    api.wallPhoto(user.sub, goal.id).then((d) => setPhoto(d.photo)).catch(() => {});
  }, [user.sub, goal.id, goal.hasPhoto]);
  return (
    <Modal onClose={onClose} label="Propósito publicado">
      <div className="dale-detail">
        <p className="dale-kicker">{user.name} cumplió</p>
        <h2 className="Fredoka">{goal.title}</h2>
        <Trophy3D id={goal.trophy} height={220} />
        {goal.quote && <p className="dale-quote">“{goal.quote}”</p>}
        {goal.note && <p className="dale-note">{goal.note}</p>}
        {goal.hasPhoto && (photo ? <img className="dale-detail-photo" src={photo} alt={`Foto del logro de ${user.name}`} /> : <p className="dale-muted">Cargando foto…</p>)}
      </div>
    </Modal>
  );
}
