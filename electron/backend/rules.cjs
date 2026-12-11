// Regler: sorterer e-post automatisk når den kommer inn, eller når du kjører dem manuelt.
const db = require('./db.cjs');
const mail = require('./mail.cjs');

function list() {
  return db.get().prepare('SELECT * FROM rules ORDER BY sort, name').all().map((r) => ({
    id: r.id, accountId: r.account_id, name: r.name, enabled: !!r.enabled, matchAll: !!r.match_all,
    conditions: JSON.parse(r.conditions), actions: JSON.parse(r.actions), stop: !!r.stop,
  }));
}

function save(rule) {
  const d = db.get();
  const id = rule.id || `r${Date.now().toString(36)}`;
  d.prepare(`INSERT INTO rules(id, account_id, name, enabled, match_all, conditions, actions, stop, sort) VALUES(?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET account_id=excluded.account_id, name=excluded.name, enabled=excluded.enabled, match_all=excluded.match_all,
    conditions=excluded.conditions, actions=excluded.actions, stop=excluded.stop`)
    .run(id, rule.accountId || null, rule.name, rule.enabled ? 1 : 0, rule.matchAll ? 1 : 0, JSON.stringify(rule.conditions || []), JSON.stringify(rule.actions || []), rule.stop ? 1 : 0, rule.sort ?? 0);
  return id;
}

function remove(id) { db.get().prepare('DELETE FROM rules WHERE id = ?').run(id); }

function fieldValue(m, field) {
  const ppl = (j) => JSON.parse(j || '[]').map((p) => `${p.name} <${p.email}>`).join(', ');
  switch (field) {
    case 'from': return `${m.from_name || ''} <${m.from_email || ''}>`;
    case 'to': return `${ppl(m.to_json)}, ${ppl(m.cc_json)}`;
    case 'subject': return m.subject || '';
    case 'body': return m.body_text || m.preview || '';
    case 'any': return [m.subject, m.from_name, m.from_email, ppl(m.to_json), m.body_text || m.preview].join(' ');
    default: return '';
  }
}

function test(m, c) {
  if (c.field === 'hasAttachment') return JSON.parse(m.att_json || '[]').length > 0;
  const v = fieldValue(m, c.field).toLowerCase();
  const x = String(c.value || '').toLowerCase();
  switch (c.op) {
    case 'contains': return v.includes(x);
    case 'notContains': return !v.includes(x);
    case 'equals': return v.trim() === x.trim();
    case 'startsWith': return v.startsWith(x);
    case 'endsWith': return v.endsWith(x);
    default: return false;
  }
}

function matches(m, rule) {
  if (!rule.conditions.length) return false;
  return rule.matchAll ? rule.conditions.every((c) => test(m, c)) : rule.conditions.some((c) => test(m, c));
}

/** Kjør reglene på gitte meldinger. Returnerer antall meldinger som ble påvirket. */
async function apply(ids, onlyRuleId) {
  const d = db.get();
  const rules = list().filter((r) => r.enabled && (!onlyRuleId || r.id === onlyRuleId));
  if (!rules.length) return 0;
  let hits = 0;
  for (const id of ids) {
    let m = d.prepare('SELECT * FROM messages WHERE id = ?').get(id);
    if (!m) continue;
    let hit = false;
    for (const r of rules) {
      if (r.accountId && r.accountId !== m.account_id) continue;
      if (!matches(m, r)) continue;
      hit = true;
      let currentId = m.id;
      for (const a of r.actions) {
        try {
          if (a.type === 'markRead') await mail.setFlags([currentId], { seen: true });
          else if (a.type === 'flag') await mail.setFlags([currentId], { flagged: true });
          else if (a.type === 'pin') mail.setLocal([currentId], { pinned: true });
          else if (a.type === 'category') {
            const cur = JSON.parse(d.prepare('SELECT categories FROM messages WHERE id = ?').get(currentId)?.categories || '[]');
            mail.setLocal([currentId], { categories: [...new Set([...cur, a.value])] });
          } else if (a.type === 'move' && a.value && a.value !== m.folder_id) {
            const moved = await mail.move([currentId], a.value);
            currentId = moved[currentId] || currentId;
          } else if (a.type === 'delete') { await mail.remove([currentId]); break; }
        } catch { /* én feil skal ikke stoppe resten */ }
      }
      m = d.prepare('SELECT * FROM messages WHERE id = ?').get(currentId) || m;
      if (r.stop) break;
    }
    if (hit) hits++;
  }
  return hits;
}

/** Kjør en regel (eller alle) på alle meldinger i en mappe */
async function runOnFolder(folderId, ruleId) {
  const ids = db.get().prepare('SELECT id FROM messages WHERE folder_id = ?').all(folderId).map((r) => r.id);
  return apply(ids, ruleId);
}

module.exports = { list, save, remove, apply, runOnFolder, matches };
