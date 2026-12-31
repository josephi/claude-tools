export const MIN_FREE_MB = 2500;
export const MAX_LOAD_PER_CPU = 0.8;

const NEEDS_THIS_MACHINE = /\b(docker|podman|compose|containers?|localhost|browser|chrome|screenshots?|visual|e2e|playwright|gcloud|vpn|gpu|device|staging|deploy\w*|production|secrets?|local (data|stack|files?))\b/i;
const NEEDS_ONLY_THE_REPO = /\b(docs?|documentation|readme|research|investigate|refactor|rename|lint|types?|unit tests?|dead code|i18n|translations?)\b/i;

const place = (where, reasons) => ({ place: where, reasons });

export function machineBusy({ freeMb, loadPerCpu, heavyTasks = 0 } = {}) {
  if (heavyTasks > 0) return 'a heavy task is already running here';
  if (freeMb !== undefined && freeMb < MIN_FREE_MB) return `only ${freeMb} MB of memory is free`;
  if (loadPerCpu !== undefined && loadPerCpu > MAX_LOAD_PER_CPU) return `load per CPU is ${loadPerCpu.toFixed(2)}`;
  return null;
}

export function choosePlace({ ownerPlace, role = 'task', title = '', labels = [], branchPushed = true, machine } = {}) {
  if (ownerPlace) return place(ownerPlace, ['the owner chose it']);
  if (role !== 'task') return place('local', ['a lead talks to the other terminals on this machine']);
  if (!branchPushed) return place('local', ['a cloud session copies the checked-out branch from GitHub, and it is not an up-to-date base branch']);

  const text = [title, ...labels].join(' ');
  const local = text.match(NEEDS_THIS_MACHINE);
  if (local) return place('local', [`needs this machine: "${local[0]}"`]);

  const busy = machineBusy(machine);
  const repoOnly = text.match(NEEDS_ONLY_THE_REPO);
  if (repoOnly) return place('cloud', [`needs only the repo: "${repoOnly[0]}"`]);
  if (busy) return place('cloud', [busy]);
  return place('local', ['this machine has room, and the safety hooks run here']);
}
