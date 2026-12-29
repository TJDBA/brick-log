import assert from "node:assert/strict";

const base = process.env.APP_URL ?? "http://127.0.0.1:3000";

async function api(path, init) {
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`${path} ${response.status} ${data.error ?? ""}`);
  }
  return data;
}

async function resetOwned() {
  const { sets } = await api("/api/sets");
  for (const set of sets) {
    await api(`/api/sets/${set.id}`, { method: "DELETE" });
  }
  const { minifigs } = await api("/api/minifigs");
  for (const fig of minifigs) {
    await api(`/api/minifigs/${fig.id}`, { method: "DELETE" });
  }
}

await resetOwned();

const barcodeScan = await api("/api/scan", {
  method: "POST",
  body: JSON.stringify({ text: "5702015869935", format: "EAN13" }),
});
assert.equal(barcodeScan.kind, "barcode");
assert.equal(barcodeScan.defaultStatus, "unbuilt");
assert.equal(barcodeScan.promptMoveToBuilt, false);
assert.equal(barcodeScan.barcode, "5702015869935");

const createdUnbuilt = await api("/api/sets", {
  method: "POST",
  body: JSON.stringify({
    setNumber: "21318",
    name: "Tree House",
    theme: "Ideas",
    status: "unbuilt",
    quantity: 1,
    barcode: "5702016618372",
  }),
});
assert.equal(createdUnbuilt.set.status, "unbuilt");

const qrWithUnbuilt = await api("/api/scan", {
  method: "POST",
  body: JSON.stringify({
    text: "https://www.lego.com/en-us/service/building-instructions/21318",
    format: "QRCode",
  }),
});
assert.equal(qrWithUnbuilt.kind, "qr");
assert.equal(qrWithUnbuilt.setNumber, "21318");
assert.equal(qrWithUnbuilt.promptMoveToBuilt, true);
assert.equal(qrWithUnbuilt.unbuiltMatch.id, createdUnbuilt.set.id);
assert.equal(qrWithUnbuilt.defaultStatus, "built");

const moved = await api(`/api/sets/${createdUnbuilt.set.id}/move-to-built`, { method: "POST" });
assert.equal(moved.set.status, "built");
assert.equal(moved.set.quantity, 1);

const qrWithoutUnbuilt = await api("/api/scan", {
  method: "POST",
  body: JSON.stringify({ text: "10307", format: "QRCode" }),
});
assert.equal(qrWithoutUnbuilt.kind, "qr");
assert.equal(qrWithoutUnbuilt.setNumber, "10307");
assert.equal(qrWithoutUnbuilt.promptMoveToBuilt, false);
assert.equal(qrWithoutUnbuilt.defaultStatus, "built");

// Booklet QR codes carry the zero-padded set number in the URL path.
const bookletScan = await api("/api/scan", {
  method: "POST",
  body: JSON.stringify({
    text: "https://lego.com/GO/38/0042171/6509262/JVSKX95JPPVHQHRQ5",
    format: "QRCode",
  }),
});
assert.equal(bookletScan.kind, "qr");
assert.equal(bookletScan.setNumber.split("-")[0], "42171");
assert.equal(bookletScan.defaultStatus, "built");

const bookletRedirect = await api("/api/scan", {
  method: "POST",
  body: JSON.stringify({
    text: "https://redirect.prod.dbix.i.lego.com/0042171/6509262/JVSKX95JPPVHQHRQ5",
    format: "QRCode",
  }),
});
assert.equal(bookletRedirect.setNumber.split("-")[0], "42171");

const bookletWithoutSet = await api("/api/scan", {
  method: "POST",
  body: JSON.stringify({
    text: "https://www.lego.com/scan?code=JVSKX95JPPVHQHRQ5",
    format: "QRCode",
  }),
});
assert.equal(bookletWithoutSet.needsSetNumber, true);
assert.equal(bookletWithoutSet.setNumber, "");

const confirmed = await api("/api/scan", {
  method: "POST",
  body: JSON.stringify({
    text: "https://lego.com/GO/38/0042171/6509262/JVSKX95JPPVHQHRQ5",
    format: "QRCode",
    setNumber: "42171",
  }),
});
assert.equal(confirmed.setNumber, "42171");
assert.equal(confirmed.defaultStatus, "built");

const qtyUnbuilt = await api("/api/sets", {
  method: "POST",
  body: JSON.stringify({
    setNumber: "10307",
    name: "Eiffel Tower",
    status: "unbuilt",
    quantity: 2,
  }),
});
const split = await api(`/api/sets/${qtyUnbuilt.set.id}/move-to-built`, { method: "POST" });
assert.equal(split.set.status, "built");
assert.equal(split.set.quantity, 1);
const afterSplit = await api("/api/sets");
const leftover = afterSplit.sets.find((set) => set.id === qtyUnbuilt.set.id);
assert.equal(leftover.status, "unbuilt");
assert.equal(leftover.quantity, 1);

await api("/api/sets", {
  method: "POST",
  body: JSON.stringify({
    setNumber: "75192",
    name: "Millennium Falcon",
    status: "built",
    quantity: 1,
    barcode: "5702015869935",
  }),
});
await api("/api/sets", {
  method: "POST",
  body: JSON.stringify({
    setNumber: "75192",
    name: "Millennium Falcon",
    status: "unbuilt",
    quantity: 1,
    barcode: "5702015869935",
  }),
});
const ownedScan = await api("/api/scan", {
  method: "POST",
  body: JSON.stringify({ text: "5702015869935", format: "EAN13" }),
});
assert.equal(ownedScan.ownership.owned, true);
assert.equal(ownedScan.ownership.built, 1);
assert.equal(ownedScan.ownership.unbuilt, 1);
assert.match(ownedScan.ownership.label, /ALREADY IN YOUR COLLECTION: 1 Built, 1 Unbuilt/);

const shopOwned = await api("/api/scan", {
  method: "POST",
  body: JSON.stringify({ text: "5702015869935", format: "EAN13" }),
});
assert.equal(shopOwned.ownership.owned, true);
assert.equal(shopOwned.ownership.built, 1);
assert.equal(shopOwned.ownership.unbuilt, 1);

const shopMissing = await api("/api/scan", {
  method: "POST",
  body: JSON.stringify({ text: "42171", format: "QRCode" }),
});
assert.equal(shopMissing.setNumber, "42171");
assert.equal(shopMissing.ownership.owned, false);

const shopAdded = await api("/api/sets/add-unbuilt", {
  method: "POST",
  body: JSON.stringify({
    setNumber: shopMissing.setNumber,
    name: shopMissing.lookup?.name || "Contact Hopper",
    theme: shopMissing.lookup?.theme || "",
    imageUrl: shopMissing.lookup?.imageUrl || "",
    year: shopMissing.lookup?.year ?? null,
    pieces: shopMissing.lookup?.pieces ?? null,
  }),
});
assert.equal(shopAdded.set.status, "unbuilt");
assert.equal(shopAdded.set.setNumber, "42171");

const shopAfterAdd = await api("/api/scan", {
  method: "POST",
  body: JSON.stringify({ text: "42171", format: "QRCode" }),
});
assert.equal(shopAfterAdd.ownership.owned, true);
assert.equal(shopAfterAdd.ownership.unbuilt, 1);

const figs = await api("/api/minifigs", {
  method: "POST",
  body: JSON.stringify({ name: "Highwayman", series: "Series 8", figNumber: "col095", quantity: 1, status: "owned" }),
});
assert.equal(figs.minifig.name, "Highwayman");

const csv = "Set #,Name,Theme,Status,Quantity,Minifigures\n10281,Bonsai Tree,Botanicals,Unbuilt,1,";
const preview = await api("/api/import", {
  method: "POST",
  body: JSON.stringify({ csv, preview: true }),
});
assert.equal(preview.mapping["Set #"], "setNumber");
assert.equal(preview.preview[0].name, "Bonsai Tree");
const imported = await api("/api/import", {
  method: "POST",
  body: JSON.stringify({ csv, duplicateMode: "skip" }),
});
assert.equal(imported.imported, 1);

// Bulk scanning: add-built creates then increments, remove-one undoes.
const bulkOne = await api("/api/sets/add-built", {
  method: "POST",
  body: JSON.stringify({ setNumber: "21330", name: "Home Alone" }),
});
assert.equal(bulkOne.created, true);
assert.equal(bulkOne.set.status, "built");
const bulkTwo = await api("/api/sets/add-built", {
  method: "POST",
  body: JSON.stringify({ setNumber: "21330", name: "Home Alone" }),
});
assert.equal(bulkTwo.created, false);
assert.equal(bulkTwo.set.id, bulkOne.set.id);
assert.equal(bulkTwo.set.quantity, 2);
await api(`/api/sets/${bulkOne.set.id}/remove-one`, { method: "POST" });
const afterUndo = await api("/api/sets");
assert.equal(afterUndo.sets.find((set) => set.id === bulkOne.set.id).quantity, 1);
await api(`/api/sets/${bulkOne.set.id}/remove-one`, { method: "POST" });
assert.equal((await api("/api/sets")).sets.some((set) => set.id === bulkOne.set.id), false);

await api(`/api/minifigs/${figs.minifig.id}`, { method: "DELETE" });
await resetOwned();
const leftoverFigs = await api("/api/minifigs");
for (const fig of leftoverFigs.minifigs) {
  await api(`/api/minifigs/${fig.id}`, { method: "DELETE" });
}
console.log("scan workflow tests passed");
