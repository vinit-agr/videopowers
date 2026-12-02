// Helper for draft-lock.test.ts: claims the background draft lock of MK (argv[2]), prints the result, then stays
// alive for argv[3] ms so the claim stays live while the other claimants try.
import { claimDraftRun } from "../draftlock";

const r = claimDraftRun(process.argv[2]);
process.stdout.write(JSON.stringify({ held: r.held, pid: process.pid, owner: r.owner.pid }) + "\n");
setTimeout(() => undefined, Number(process.argv[3] ?? 3000));
