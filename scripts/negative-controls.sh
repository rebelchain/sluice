#!/usr/bin/env bash
# Mutation check (RED-2): every patch must turn its test red for the stated reason, and reverting
# it must turn the test green again.
# Usage: negative-controls.sh [--self-test]      (run from anywhere inside the repo)
#
# qa/mutations/manifest.json is a JSON array, one object per patch, all fields non-empty strings:
#   [{"id": "NC-01", "patch": "NC-01-cap.patch", "test": "forge test --match-test testCap",
#     "invariant": "INV-1", "expect": "amount exceeds cap"}]
# "patch" is a file name inside qa/mutations/. "test" runs with bash -c from the repo root.
# "expect" is a piece of the invariant's assertion message; it must appear in the red output.
# Do not use the test name: a test runner can print it for unrelated failures.
# Each test command gets NC_TIMEOUT seconds (default 600). Past that the entry fails, whatever the
# output says. After every test command, whether it finished or not, whatever is still running in
# its process group is killed, so a server left behind cannot answer the next run.
#
# Last line: NEGATIVE CONTROLS: k/N. Exit 0 only when k = N and N > 0.

set -u -o pipefail

SELF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/$(basename "${BASH_SOURCE[0]}")"
MUTATIONS="qa/mutations"

# ---------- run ----------

PASSED=0
TOTAL=0
APPLIED=""
WORK=""

# Runs $1 with bash -c, output to $2, at most NC_TIMEOUT seconds. The command gets its own process
# group, which is killed once the command ends; $WORK/timeout exists afterwards if the limit was hit.
# A signal (Ctrl-C) kills the group and then this runner, so the traps above revert the patch.
run_test() {
  rm -f "$WORK/timeout"
  python3 -I - "$1" "$2" "$TIMEOUT" "$WORK/timeout" <<'PY'
import os, signal, subprocess, sys, time

command, log, timeout, flag = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4]
received = []
for number in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
    if signal.getsignal(number) != signal.SIG_IGN:
        signal.signal(number, lambda n, frame: received.append(n))

with open(log, "wb") as out:
    child = subprocess.Popen(["bash", "-c", command], stdin=subprocess.DEVNULL, stdout=out,
                             stderr=subprocess.STDOUT, start_new_session=True)

def alive():
    child.poll()
    try:
        os.killpg(child.pid, 0)
    except OSError:
        return False
    return True

def stop():
    for number in (signal.SIGTERM, signal.SIGKILL):
        try:
            os.killpg(child.pid, number)
        except OSError:
            return
        end = time.monotonic() + 3
        while alive() and time.monotonic() < end:
            time.sleep(0.05)

deadline = time.monotonic() + timeout
while child.poll() is None and not received and time.monotonic() < deadline:
    time.sleep(0.05)
timed_out = child.poll() is None and not received
stop()  # the command itself, and anything it left in its process group
if received:
    signal.signal(received[0], signal.SIG_DFL)
    os.kill(os.getpid(), received[0])
if timed_out:
    open(flag, "w").close()
    sys.exit(124)
sys.exit(child.returncode if child.returncode >= 0 else 128 - child.returncode)
PY
}

tree_status() { git status --porcelain --untracked-files=all; }

# Reverts the current patch if it is still in the tree. Called on every way out.
revert_applied() {
  [ -n "$APPLIED" ] || return 0
  if git apply -R --check "$APPLIED" 2>/dev/null; then
    git apply -R "$APPLIED" && APPLIED="" && return 0
  elif git apply --check "$APPLIED" 2>/dev/null; then
    APPLIED=""
    return 0
  fi
  echo "[FAIL] could not revert $APPLIED; the tree still differs, restore it by hand:"
  tree_status
  return 1
}

finish() {
  local code=$?
  trap '' INT TERM HUP
  revert_applied || code=1
  [ -n "$WORK" ] && rm -rf "$WORK"
  echo "NEGATIVE CONTROLS: $PASSED/$TOTAL"
  exit "$code"
}

# Writes the validated entries to $1 as NUL separated fields and the entry count to $2.
# Prints one [FAIL] line per problem and exits 1 if there is any.
read_manifest() {
  python3 -I - "$MUTATIONS" "$1" "$2" <<'PY'
import json, os, sys

root, out, count = sys.argv[1:4]
fields = ("id", "patch", "test", "invariant", "expect")
problems = []
entries = []
try:
    with open(os.path.join(root, "manifest.json"), encoding="utf-8") as f:
        entries = json.load(f)
    if not isinstance(entries, list):
        problems.append("manifest.json is not a JSON array")
        entries = []
    elif not entries:
        problems.append("manifest is empty")
except (OSError, ValueError) as e:
    problems.append("cannot read manifest.json: %s" % e)

seen = {"id": set(), "patch": set()}
for n, entry in enumerate(entries, 1):
    if not isinstance(entry, dict):
        problems.append("entry %d is not an object" % n)
        continue
    bad = [k for k in fields
           if not isinstance(entry.get(k), str) or not entry[k].strip() or "\0" in entry[k]]
    for k in bad:
        problems.append("entry %d: empty or missing field '%s'" % (n, k))
    for k in seen:
        if k not in bad:
            if entry[k] in seen[k]:
                problems.append("entry %d: duplicate %s '%s'" % (n, k, entry[k]))
            seen[k].add(entry[k])
    if "patch" not in bad:
        name = entry["patch"]
        if os.path.basename(name) != name or not name.endswith(".patch"):
            problems.append("entry %d: patch must be a *.patch file name, got '%s'" % (n, name))
        elif not os.path.isfile(os.path.join(root, name)):
            problems.append("entry %d: entry without patch, '%s' not found" % (n, name))

if os.path.isdir(root):
    for name in sorted(os.listdir(root)):
        if name.endswith(".patch") and name not in seen["patch"]:
            problems.append("patch without entry: %s" % name)

with open(count, "w") as f:
    f.write(str(len(entries)))
if problems:
    for p in problems:
        print("[FAIL] " + p)
    sys.exit(1)
with open(out, "wb") as f:
    for entry in entries:
        for k in fields:
            f.write(entry[k].encode("utf-8") + b"\0")
PY
}

# True when file $1 contains text $2, ignoring terminal color codes.
contains() {
  python3 -I -c '
import re, sys
data = re.sub(rb"\x1b\[[0-9;]*[A-Za-z]", b"", open(sys.argv[1], "rb").read())
sys.exit(0 if sys.argv[2].encode("utf-8", "surrogateescape") in data else 1)
' "$1" "$2"
}

show_tail() {
  echo "    last lines of the output:"
  tail -n 15 "$1" | sed 's/^/    | /'
}

run_entry() {
  local id=$1 patch="$MUTATIONS/$2" cmd=$3 invariant=$4 expect=$5
  local label="$id ($invariant)" log="$WORK/test.log" red green problem=""

  APPLIED="$patch"
  if ! git apply "$patch" 2>"$log"; then
    APPLIED=""
    echo "[FAIL] $label: patch does not apply"
    show_tail "$log"
    return 0
  fi

  run_test "$cmd" "$log"
  red=$?
  if [ -e "$WORK/timeout" ]; then
    problem="test exceeded NC_TIMEOUT (${TIMEOUT}s) with the patch applied"
  elif [ "$red" -eq 0 ]; then
    problem="test stayed green with the patch applied"
  elif ! contains "$log" "$expect"; then
    problem="test is red (exit $red) but the output lacks the expected text: $expect"
  fi
  if [ -n "$problem" ]; then
    echo "[FAIL] $label: $problem"
    show_tail "$log"
  fi

  revert_applied || exit 1

  run_test "$cmd" "$log"
  green=$?
  if [ -e "$WORK/timeout" ]; then
    echo "[FAIL] $label: test exceeded NC_TIMEOUT (${TIMEOUT}s) after the patch was reverted"
    show_tail "$log"
  elif [ "$green" -ne 0 ]; then
    echo "[FAIL] $label: test is not green after the patch was reverted (exit $green)"
    show_tail "$log"
  elif [ -z "$problem" ]; then
    echo "[PASS] $label: red with the patch, green without it"
    PASSED=$((PASSED + 1))
  fi

  # A test that leaves files behind would make later results depend on them.
  if [ -n "$(tree_status)" ]; then
    echo "[FAIL] $label: the test command left the tree not clean:"
    tree_status
    PASSED=0
    exit 1
  fi
}

run() {
  local top dirty id patch cmd invariant expect
  trap finish EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
  trap 'exit 129' HUP

  TIMEOUT=${NC_TIMEOUT:-600}
  if ! [[ $TIMEOUT =~ ^[1-9][0-9]*$ ]]; then
    echo "[FAIL] NC_TIMEOUT must be a positive whole number of seconds, got '$TIMEOUT'"
    exit 1
  fi

  top=$(git rev-parse --show-toplevel) || { echo "[FAIL] not inside a git repository"; exit 1; }
  cd "$top" || exit 1
  dirty=$(tree_status) || { echo "[FAIL] git status failed"; exit 1; }
  if [ -n "$dirty" ]; then
    echo "[FAIL] tree is not clean (commit or remove these first):"
    echo "$dirty"
    exit 1
  fi

  WORK=$(mktemp -d) || exit 1
  if ! read_manifest "$WORK/entries" "$WORK/count"; then
    [ -s "$WORK/count" ] && TOTAL=$(cat "$WORK/count")
    exit 1
  fi
  TOTAL=$(cat "$WORK/count")

  while IFS= read -r -d '' id <&3 && IFS= read -r -d '' patch <&3 && IFS= read -r -d '' cmd <&3 &&
    IFS= read -r -d '' invariant <&3 && IFS= read -r -d '' expect <&3; do
    run_entry "$id" "$patch" "$cmd" "$invariant" "$expect"
  done 3<"$WORK/entries"

  [ "$TOTAL" -gt 0 ] && [ "$PASSED" -eq "$TOTAL" ] && exit 0
  exit 1
}

# ---------- self-test ----------

ST_FAILED=0
ST_TMP=""
ST_REPOS=0

report() { # name, ok (0 or 1), detail
  if [ "$2" -eq 0 ]; then
    echo "PASS $1"
  else
    echo "FAIL $1"
    printf '%s\n' "$3" | sed 's/^/    /'
    ST_FAILED=$((ST_FAILED + 1))
  fi
}

commit_all() {
  git -C "$1" add -A -f &&
    git -C "$1" -c user.name=t -c user.email=t@t.invalid commit -q --allow-empty -m c
}

# Makes $REPO with two source files and test.sh, which plays the part of a test suite.
make_repo() {
  ST_REPOS=$((ST_REPOS + 1))
  REPO="$ST_TMP/repo$ST_REPOS"
  mkdir -p "$REPO/$MUTATIONS"
  git -C "$REPO" init -q
  echo 'LIMIT=10' >"$REPO/cap.sh"
  echo 'OWNER=alice' >"$REPO/auth.sh"
  cat >"$REPO/test.sh" <<'EOF'
. ./cap.sh || { echo "compile error"; exit 2; }
. ./auth.sh || { echo "compile error"; exit 2; }
case "$1" in
  cap) [ "$LIMIT" = 10 ] || { echo "assertion: amount exceeds cap"; exit 1; } ;;
  auth) [ "$OWNER" = alice ] || { echo "assertion: caller is not owner"; exit 1; } ;;
esac
echo ok
EOF
}

# Writes a patch that replaces the content of file $2 with $3; the file stays unchanged.
make_patch() {
  cp "$REPO/$2" "$ST_TMP/original"
  git -C "$REPO" add -A -f
  printf '%s\n' "$3" >"$REPO/$2"
  git -C "$REPO" diff -- "$2" >"$REPO/$MUTATIONS/$1"
  cp "$ST_TMP/original" "$REPO/$2"
}

# Arguments: groups of id, patch, test, invariant, expect.
make_manifest() {
  python3 -I -c '
import json, sys
a = sys.argv[1:]
keys = ("id", "patch", "test", "invariant", "expect")
print(json.dumps([dict(zip(keys, a[i:i + 5])) for i in range(0, len(a), 5)], indent=2))
' "$@" >"$REPO/$MUTATIONS/manifest.json"
}

CAP=(NC-01 NC-01-cap.patch "bash test.sh cap" INV-1 "amount exceeds cap")
AUTH=(NC-02 NC-02-auth.patch "bash test.sh auth" INV-2 "caller is not owner")

# A repo with two good controls.
good_repo() {
  make_repo
  make_patch NC-01-cap.patch cap.sh 'LIMIT=999'
  make_patch NC-02-auth.patch auth.sh 'OWNER=mallory'
  make_manifest "${CAP[@]}" "${AUTH[@]}"
}

# name, wanted exit code, wanted last line, then substrings that must be in the output.
# Also requires that the source files and the tree are as committed afterwards.
check() {
  local name=$1 code=$2 last=$3 out got ok=0 s
  shift 3
  out=$(cd "$REPO" && bash "$SELF" 2>&1)
  got=$?
  [ "$got" -eq "$code" ] || ok=1
  [ "$(printf '%s\n' "$out" | tail -n 1)" = "$last" ] || ok=1
  for s in "$@"; do
    case "$out" in *"$s"*) ;; *) ok=1 ;; esac
  done
  [ -z "$(git -C "$REPO" status --porcelain --untracked-files=all)" ] || ok=1
  report "$name" "$ok" "exit=$got
$out"
}

# Runs the script in its own process group and sends SIGINT to it, as Ctrl-C does, once file $1
# exists. With no such file it is only an outer time limit: SIGINT after 20 seconds.
interrupt() {
  python3 -I - "$SELF" "$REPO" "${1-}" <<'PY'
import os, signal, subprocess, sys, time

script, repo, marker = sys.argv[1:4]
p = subprocess.Popen(["bash", script], cwd=repo, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                     start_new_session=True,
                     preexec_fn=lambda: signal.signal(signal.SIGINT, signal.SIG_DFL))
deadline = time.time() + 20
while not (marker and os.path.exists(marker)) and p.poll() is None and time.time() < deadline:
    time.sleep(0.05)
reached = bool(marker) and os.path.exists(marker)
if p.poll() is None:
    os.killpg(p.pid, signal.SIGINT)
try:
    out = p.communicate(timeout=20)[0]
except subprocess.TimeoutExpired:
    os.killpg(p.pid, signal.SIGKILL)
    out = p.communicate()[0]
sys.stdout.write(out.decode(errors="replace"))
print("marker=%d exit=%d" % (reached, p.returncode))
PY
}

# True when none of the processes listed in file $1 is still running. Lists at least $2 of them.
all_gone() {
  local pid state
  [ "$(wc -l <"$1")" -ge "$2" ] || return 1
  while read -r pid; do
    state=$(ps -o stat= -p "$pid" 2>/dev/null)
    case "$state" in "" | *Z*) ;; *) return 1 ;; esac
  done <"$1"
}

self_test() {
  local out ok
  ST_TMP=$(mktemp -d "${TMPDIR:-/tmp}/negative-controls-selftest-XXXXXX") || return 1
  trap 'rm -rf "$ST_TMP"' EXIT
  export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1

  good_repo && commit_all "$REPO"
  check "all controls pass: N/N" 0 "NEGATIVE CONTROLS: 2/2" "[PASS] NC-01 (INV-1)" "[PASS] NC-02 (INV-2)"

  make_repo
  make_patch NC-01-cap.patch cap.sh 'LIMIT=10 # harmless'
  make_patch NC-02-auth.patch auth.sh 'OWNER=mallory'
  make_manifest "${CAP[@]}" "${AUTH[@]}"
  commit_all "$REPO"
  check "test stays green with the patch" 1 "NEGATIVE CONTROLS: 1/2" "stayed green"

  make_repo
  make_patch NC-01-cap.patch cap.sh 'LIMIT=('
  make_manifest "${CAP[@]}"
  commit_all "$REPO"
  check "red because of a compile error" 1 "NEGATIVE CONTROLS: 0/1" "lacks the expected text" "compile error"

  good_repo && commit_all "$REPO"
  echo stray >"$REPO/untracked.txt"
  make_manifest NC-01 NC-01-cap.patch "touch '$ST_TMP/ran'; bash test.sh cap" INV-1 "amount exceeds cap"
  out=$(cd "$REPO" && bash "$SELF" 2>&1)
  ok=$?
  [ "$ok" -eq 1 ] && [[ $out == *"tree is not clean"* && $out == *untracked.txt* ]] && [ ! -e "$ST_TMP/ran" ]
  report "dirty tree (modified and untracked) is refused" $? "exit=$ok
$out"

  good_repo && commit_all "$REPO"
  echo stray >"$REPO/untracked.txt"
  out=$(cd "$REPO" && bash "$SELF" 2>&1)
  ok=$?
  [ "$ok" -eq 1 ] && [[ $out == *"tree is not clean"* && $out == *"NEGATIVE CONTROLS: 0/0" ]]
  report "dirty tree (untracked only) is refused" $? "exit=$ok
$out"

  good_repo
  sed 's/^-LIMIT=10$/-LIMIT=77/' "$REPO/$MUTATIONS/NC-01-cap.patch" >"$ST_TMP/edited" &&
    cp "$ST_TMP/edited" "$REPO/$MUTATIONS/NC-01-cap.patch"
  commit_all "$REPO"
  check "patch does not apply" 1 "NEGATIVE CONTROLS: 1/2" "patch does not apply"

  make_repo
  echo '[]' >"$REPO/$MUTATIONS/manifest.json"
  commit_all "$REPO"
  check "empty manifest" 1 "NEGATIVE CONTROLS: 0/0" "manifest is empty"

  good_repo
  make_manifest "${CAP[@]}"
  commit_all "$REPO"
  check "patch without entry" 1 "NEGATIVE CONTROLS: 0/1" "patch without entry: NC-02-auth.patch"

  good_repo
  rm "$REPO/$MUTATIONS/NC-02-auth.patch"
  commit_all "$REPO"
  check "entry without patch" 1 "NEGATIVE CONTROLS: 0/2" "entry without patch"

  good_repo
  make_manifest NC-01 NC-01-cap.patch "bash test.sh cap" INV-1 "" "${AUTH[@]}"
  commit_all "$REPO"
  check "empty field" 1 "NEGATIVE CONTROLS: 0/2" "empty or missing field 'expect'"

  make_repo
  make_patch NC-01-cap.patch cap.sh 'LIMIT=999'
  make_manifest NC-01 NC-01-cap.patch "echo amount exceeds cap; exit 1" INV-1 "amount exceeds cap"
  commit_all "$REPO"
  check "not green after revert" 1 "NEGATIVE CONTROLS: 0/1" "not green after the patch was reverted"

  make_repo
  make_patch NC-01-cap.patch cap.sh 'LIMIT=999'
  make_manifest NC-01 NC-01-cap.patch "touch leftover; bash test.sh cap" INV-1 "amount exceeds cap"
  commit_all "$REPO"
  out=$(cd "$REPO" && bash "$SELF" 2>&1)
  ok=$?
  [ "$ok" -eq 1 ] && [[ $out == *"left the tree not clean"* && $out == *"NEGATIVE CONTROLS: 0/1" ]] &&
    git -C "$REPO" diff --quiet
  report "test command leaves files behind" $? "exit=$ok
$out"

  make_repo
  make_patch NC-01-cap.patch cap.sh 'LIMIT=999'
  make_manifest NC-01 NC-01-cap.patch \
    "grep -q 999 cap.sh && { sleep 30 & echo \$! >'$ST_TMP/int-pids'; touch '$ST_TMP/applied'; wait; }; true" \
    INV-1 "amount exceeds cap"
  commit_all "$REPO"
  out=$(interrupt "$ST_TMP/applied")
  [[ $out == *"marker=1 exit=130"* && $out == *"NEGATIVE CONTROLS: 0/1"* ]] &&
    all_gone "$ST_TMP/int-pids" 1 &&
    [ -z "$(git -C "$REPO" status --porcelain --untracked-files=all)" ]
  ok=$?
  report "SIGINT: patch reverted, tree clean" "$ok" "$out
$(git -C "$REPO" status --porcelain)"

  # Prints the expected text, then hangs with two children, one of which ignores SIGTERM.
  make_repo
  make_patch NC-01-cap.patch cap.sh 'LIMIT=999'
  make_manifest NC-01 NC-01-cap.patch \
    "if grep -q 999 cap.sh; then echo amount exceeds cap; sleep 40 & echo \$! >>'$ST_TMP/pids'; (trap '' TERM; exec sleep 40) & echo \$! >>'$ST_TMP/pids'; wait; exit 1; fi" \
    INV-1 "amount exceeds cap"
  commit_all "$REPO"
  out=$(NC_TIMEOUT=2 interrupt)
  [[ $out == *"test exceeded NC_TIMEOUT (2s) with the patch applied"* && $out == *"marker=0 exit=1"* &&
    $out == *"NEGATIVE CONTROLS: 0/1"* && $out != *"after the patch was reverted"* &&
    $out != *"not clean"* ]] &&
    all_gone "$ST_TMP/pids" 2 &&
    [ -z "$(git -C "$REPO" status --porcelain --untracked-files=all)" ]
  ok=$?
  report "timeout: FAIL, patch reverted, no process left" "$ok" "$out
$(git -C "$REPO" status --porcelain)"

  # Both the red and the green run finish normally and leave a process behind.
  make_repo
  make_patch NC-01-cap.patch cap.sh 'LIMIT=999'
  make_manifest NC-01 NC-01-cap.patch \
    "sleep 40 & echo \$! >>'$ST_TMP/left-pids'; bash test.sh cap" INV-1 "amount exceeds cap"
  commit_all "$REPO"
  out=$(cd "$REPO" && bash "$SELF" 2>&1)
  ok=$?
  [ "$ok" -eq 0 ] && [[ $out == *"NEGATIVE CONTROLS: 1/1" ]] && all_gone "$ST_TMP/left-pids" 2
  report "processes left by a finished test are killed" $? "exit=$ok
$out"
  local pid
  while read -r pid; do kill "$pid" 2>/dev/null; done <"$ST_TMP/left-pids"

  good_repo && commit_all "$REPO"
  out=$(cd "$REPO" && NC_TIMEOUT=soon bash "$SELF" 2>&1)
  ok=$?
  [ "$ok" -eq 1 ] && [[ $out == *"NC_TIMEOUT must be"* && $out == *"NEGATIVE CONTROLS: 0/0" ]]
  report "invalid NC_TIMEOUT is refused" $? "exit=$ok
$out"

  if [ "$ST_FAILED" -eq 0 ]; then
    echo PASS
    return 0
  fi
  echo FAIL
  return 1
}

# ---------- entry ----------

case "${1-}" in
  "") run ;;
  --self-test) self_test ;;
  *)
    echo "unknown argument: $1" >&2
    exit 2
    ;;
esac
