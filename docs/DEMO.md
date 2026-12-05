# VaniMunim 3-Minute Demo Script (D1–D5 Coverage)

## Pre-Flight (Before Pitch)

1. Run `npm run dev` (or start production server + open `http://127.0.0.1:5173/?demo=1` in Chrome for presenter fallback drawer; open a second Chrome window/tab as **Owner** signed in with PIN `9999`).
2. Verify Counter tab is signed in with Shopkeeper PIN `1234` and shows `State: Listening`, `Noise: QUIET`, and `Latency`.

## Scene-by-Scene Script (3:00 Total)

### 0:00 – 0:45 | Counter Flow, Turn-Taking & Interruption (D1, D5)

- **Say / Click**: Start speaking (or trigger `S1 Credit Sale (Hinglish)` in `?demo=1`): _"Sharma ji ko do kilo chawal aur ek litre tel udhaar likh do."_
- **Point out**: Live captions (`role="log"`), spoken read-back (`₹325`), and **Response Latency badge** updating live.
- **Interrupt mid-read-back (D1)**: Speak/send _"nahi 1 kilo chawal kar do"_ (`S2 Barge-in Correction`).
- **Point out**: Playback flushes instantly (`interrupted` turn-epoch bump), proposal revises to `1 kg chawal + 1 L tel`, read-back restarts cleanly.
- **Confirm**: Say _"haan"_ (or click **Confirm**). Watch balance + stock commit atomically.

### 0:45 – 1:30 | Vernacular Code-Switched Speech & Noise Resilience (D2)

- **Say / Click**: Toggle `Noise: HIGH` (simulated rush-hour counter), then run `S3 Tamil Stock Query`: _"Murugan Annan, toor dal stock evvalavu irukku?"_
- **Point out**: Proper Tamil/Tanglish recognition, `lang="ta"`/`lang="hi"` typography, zero accidental DB writes.

### 1:30 – 2:20 | Exception Handling & Human-in-the-Loop Approval (D3, D4)

- **Say / Click**: _"Kailash ko 5 kilo chawal udhaar likh do"_ (`S7 Over-limit Approval`), then _"haan"_.
- **Point out**: Server-side business rule catches credit-limit overrun (`APPROVAL_REQUIRED`). State becomes `AWAITING_APPROVAL` and shopkeeper cannot self-approve.
- **Switch to Owner tab (Second Device)**: Open **Approvals** tab -> review credit-limit reason -> click **Approve**.
- **Switch back to Counter tab**: Counter announces approval outcome and commits to PostgreSQL atomically.

### 2:20 – 3:00 | Visibility, Undo Safety, Statements & Commercial ROI (D5 + P2)

- **Click Timeline tab**: Show step-by-step agent/system/human audit log with per-step latency (`ms`).
- **Click Counter -> Undo Last Entry (`S15`)**: Compensating reversal restores balance & stock cleanly (`ledger_entries` remains append-only).
- **Click Statements tab (P2 Bonus)** & **Dashboard tab**: Show multilingual WhatsApp-ready khata statement + EOD summary, plus **Automation Rate, Errors Avoided, and < $0.002/tx unit economics**.

## Fallback Plan During Live Demo

- If conference Wi-Fi or mic drops: toggle `?demo=1` **Presenter Demo Controls**, click **Simulate WS Drop & Reconnect** to prove `S14` mid-workflow recovery, or use keyboard fallback input (`#counter-text-input`) with **Confirm / Cancel / Undo** buttons.
