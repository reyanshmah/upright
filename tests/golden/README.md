# Golden streams

Real recorded sessions with independently annotated results, re-scored on every
push (`tests/golden.test.ts`). Collect Timed Up and Go, Chair Stand and Balance
sessions from two or three people. A golden test compares the replay to both the
hand annotation and the stored measurement. Justify any measurement change in
the commit message. Never edit a golden file or its tolerance to make a test pass.

## Adding one

1. Get written consent to take part and share the face-blanked landmark stream in
   this repository. Keep consent forms private.
2. During the test, have a helper record the result by hand before looking at the
   automatic result. Time TUG from “Go” until the person is seated again. For
   Chair Stand, count the stands and record arm use. For Balance, record the time
   held and whether each attempted stance was completed.
3. From the test result screen, select the data download and use the
   `<id>.session.json` file. It already has face landmarks 0–10 blanked.
   Use a fresh completed Balance run because older landmark-only downloads
   lack the inputs needed to reproduce the score.
4. Save the file in this directory under a neutral name such as
   `participant-01-chair.session.json`. Add the independently measured truth:

```json
"golden": {
  "consent": true,
  "truth": { "stands": 12, "armUse": false },
  "note": "Helper-run, back camera"
}
```

TUG truth is `{ "totalSec": 9.8, "tolSec": 0.5 }`. A Balance run that ended
on stage 2 might have this truth:

```json
{
  "stages": [
    { "stage": 1, "heldS": 10, "completed": true },
    { "stage": 2, "heldS": 7.1, "completed": false }
  ],
  "tolSec": 0.5
}
```

Here `tolSec` is the allowed stopwatch difference in seconds. Set it before
comparing scores. Run `npm test -- tests/golden.test.ts` to check the fixtures.
Keep participant names, consent forms and video out of the repository.
