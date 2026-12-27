# NFC Antenna Tag Writer — Factory Troubleshooting Guide

This guide is for the factory team writing the antenna NFC tags with the
companion iOS app (distributed via TestFlight). It explains the one failure
mode we have already fixed, how to tell you have the fix, and — most
importantly — **how to investigate on your own** if tags still fail after the
fix.

The app code lives in this folder (`mobile/factory/`). The exact string written
to each tag is in [`../assets/manifest-v1.csv`](../assets/manifest-v1.csv).

---

## 1. What the app does, per tag

For each physical antenna you tap:

1. **Reads** the tag first (UID, existing content, lock status).
2. **Writes** the next unused serial's text as an NDEF Text record
   (e.g. `##1…​.`). The string comes verbatim from the manifest — the app never
   makes one up.
3. **Reads it back** and checks it matches exactly.
4. **Retail tags** (facet / sector / quadrant / paradox): **permanently locks**
   the tag, then re-reads to confirm.
   **Wi-Fi tags**: never locked.
5. **Records** the result (written / locked / verified / UID + time) to the
   phone, and you **Export CSV** at the end. That CSV is the record of truth.

A serial is only "used up" when the tag is fully written. The phone always
shows the **next serial** to write.

---

## 2. The failure we fixed (build ≤ 1.0.1 (2))

**Symptom:** a tag got physically **written and locked correctly**, but the app
**recorded nothing** for it. You would see:

- the app still showing that serial as "next" / "0 written", and/or
- re-scanning the tag: *"Tag is already locked — skipped. No serial used."*
- the exported CSV row for that serial is **blank** (no UID, no timestamps),
  even though an external reader shows the tag **is** locked and **does** carry
  that serial.

**Why it happened:** the app locked the tag *before* saving the record. If the
read right after locking glitched (common on cheap/clone tags), the save step
was skipped — the tag was already locked, but the app "forgot" it.

**Why it's dangerous:** the app would then offer the **same serial again** and
write it onto the **next** tag → two physical tags with the same serial
(duplicate identity). **This is the thing to watch for on any tags written with
the old build.**

---

## 3. The fix (build 1.0.1 (3) and later)

- The app now **saves the record *before* locking.** If anything after that
  glitches, the worst case is "saved but maybe not locked" — which is
  detectable and fixable — never "locked but not saved."
- **Re-tapping a stranded locked tag now recovers it:** if the tag is already
  locked and holds the serial the app was about to write, the app **adopts it**
  and records it (shows *"locked ✓"*), instead of skipping.
- The Written list now shows partial states clearly (see §5).

**To confirm you have the fix:** the TestFlight build is **1.0.1 (3)** or higher.

**To recover an already-stranded tag:** open its type (e.g. Sector), make sure
the "next serial" matches the tag, and **re-tap that locked tag** — it will
record itself.

---

## 4. If a tag still fails after the fix — investigate it yourself

You need a phone with a generic NFC reader app (e.g. **NFC Tools**) in addition
to the writer app.

### Step A — read the tag with the external reader, note:

| Field | Genuine NTAG215 should show | Red flag |
|---|---|---|
| **UID** | 7 bytes, starts `04:`, **unique** per tag | many tags sharing the same last bytes |
| **Writable / 可写** | `No` after locking (retail), `Yes` for Wi-Fi | — |
| **Data format** | `NFC Forum Type 2` | anything else |
| **Memory / capacity** | ~**504 bytes usable** (~540 total, 135 pages) | only **~63 bytes** → not a real NTAG215 |
| **Text record** | `##1…​.` (starts `##1`, ends `.`) | empty, truncated, or different |

### Step B — compare the content to what it *should* be

Find the serial's row in
[`manifest-v1.csv`](../assets/manifest-v1.csv) and compare the `tag_text` column
to the Text record on the tag. They must match character-for-character
(watch `l` vs `I`, `0` vs `O`).

### Step C — check what the app recorded

Open the app's **Written** list (and/or the exported CSV) and find the serial.
Match the symptom to the table below.

| Tag (external reader) | App / CSV says | Meaning & action |
|---|---|---|
| Locked, correct content | `locked ✓` with this UID | ✅ Good. Done. |
| Locked, correct content | missing / blank | Stranded record. **Re-tap** the tag → it adopts & records. If it still won't record → report (§6). |
| Locked, **wrong/foreign** content | app says "locked with different data" | Bad/foreign tag. Set aside, use a fresh tag. |
| Written, **not** locked | `NO LOCK · re-tap` | Lock didn't take. **Re-tap the SAME tag** to finish locking. |
| Locked, correct content | `locked · recheck` | Locked, but the app couldn't re-confirm. Usually fine; verify the content with the external reader, then it's good. |
| Nothing written, "NFC error" | nothing | Tag may be a clone/defective — check capacity & UID (§Step A). |

### Step D — the genuine-tag check (most likely root cause of repeat failures)

If multiple tags fail with flaky locks/reads, **the tags are probably not
genuine NTAG215.** Tell-tale signs from Step A:

- capacity shows only ~**63 bytes** instead of ~504, and/or
- several tags share the **same UID tail**.

Non-genuine tags cause exactly these flaky lock/read glitches, **and** they
cannot hold a Wi-Fi payload (~175 bytes won't fit 63 bytes). **Use genuine NXP
NTAG215** for the production run.

### Step E — the duplicate-serial check (do this before shipping)

Every **retail** serial must be on **exactly one** physical tag. In the exported
CSV: no two rows should share a serial, and every written row should have a
**unique UID**. If any serial appears on two tags (possible on tags written with
the old build), physically find both and reconcile with Arthur.

---

## 5. What the app's status words mean

- **`locked ✓`** — written, locked, and re-verified. Fully done.
- **`locked · recheck`** — locked, but the confirmation read didn't come back
  clean. Verify content with an external reader; almost always fine.
- **`NO LOCK · re-tap`** — written but the lock didn't take. Re-tap the same tag.
- **`written`** (Wi-Fi) — Wi-Fi tags are never locked; written is their done state.
- **`DEAD`** — manually retired; its serial is skipped and a spare is used next.

---

## 6. What to report if you're stuck

Send Arthur:

1. The **serial** and the tag's **UID**.
2. An **external-reader screenshot** showing: writable status, capacity/size,
   and the Text record content.
3. The app's **Written-list status** for that serial (screenshot).
4. The **build number** (TestFlight shows it, e.g. `1.0.1 (3)`).

That's enough to tell a software issue from a bad-tag issue every time.
