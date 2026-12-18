const LOCK_STATE_ID = 'hm-rpc.1.002A226996B89C.1.LOCK_STATE';
const LOCK_TARGET_ID = 'hm-rpc.1.002A226996B89C.1.LOCK_TARGET_LEVEL';
const OPEN_RESET_DELAY_MS = 7000;

// LOCK_TARGET_LEVEL is a number. Written as text ('OPEN') ioBroker refused the type and the door only
// unlocked without pulling the latch (2026-12-18). Text an older write left in the state is still read.
const LOCKED = 0, UNLOCKED = 1, OPEN = 2;
const TARGET_BY_NAME = { LOCKED: LOCKED, UNLOCKED: UNLOCKED, OPEN: OPEN };

function lockTarget() {
  const val = getState(LOCK_TARGET_ID).val;
  if (val == null || val === '') return null;
  return val in TARGET_BY_NAME ? TARGET_BY_NAME[val] : Number(val);
}

let openResetTimer = null;

on({ id: LOCK_STATE_ID, change: 'any' }, (obj) => {
  // Never let a reset scheduled for an earlier event survive: it could unlock a door that was locked since.
  if (openResetTimer) {
    clearTimeout(openResetTimer);
    openResetTimer = null;
  }

  const lockState = obj.state.val;
  const target = lockTarget();

  if (lockState == 1 && target === UNLOCKED) {
    setState(LOCK_TARGET_ID, LOCKED);
  }
  if (lockState == 2 && target === LOCKED) {
    setState(LOCK_TARGET_ID, UNLOCKED);
  }
  if (lockState == 2 && target === OPEN) {
    openResetTimer = setTimeout(() => {
      openResetTimer = null;
      if (getState(LOCK_STATE_ID).val == 2 && lockTarget() === OPEN) {
        setState(LOCK_TARGET_ID, UNLOCKED);
      }
    }, OPEN_RESET_DELAY_MS);
  }
});
