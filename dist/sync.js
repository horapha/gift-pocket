// Reapply only this device's edits, preserving changes made by family members.
export function walletChanges(before, after) {
  const previous = new Map(before.map(item => [item.id, item]));
  const remaining = new Set(after.map(item => item.id));
  return {
    removed: before.filter(item => !remaining.has(item.id)).map(item => item.id),
    edits: after.flatMap(item => {
      const old = previous.get(item.id);
      if (!old) return [{ id: item.id, added: { ...item } }];
      const fields = Object.fromEntries(Object.entries(item).filter(([key, value]) => key !== 'id' && value !== old[key]));
      return Object.keys(fields).length ? [{ id: item.id, fields }] : [];
    }),
  };
}
export function applyWalletChanges(latest, changes) {
  const items = new Map(latest.filter(item => !changes.removed.includes(item.id)).map(item => [item.id, { ...item }]));
  for (const edit of changes.edits) {
    if (edit.added) { if (!items.has(edit.id)) items.set(edit.id, { ...edit.added }); }
    else {
      if (!items.has(edit.id)) throw new Error('가족이 이 기프티콘을 삭제했어요. 목록을 새로고침해주세요.');
      items.set(edit.id, { ...items.get(edit.id), ...edit.fields });
    }
  }
  return [...items.values()];
}
export async function saveWalletChanges(changes, read, write) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const latest = await read();
    const items = applyWalletChanges(latest.items, changes);
    try { return { items, etag: await write(items, latest.etag) }; }
    catch (error) { if (error.code !== 'conflict' || attempt === 2) throw error; }
  }
}
