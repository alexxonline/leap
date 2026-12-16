import { toast } from '../components/Toast';
import { api } from './api';
import { formatBytes } from './format';

/**
 * Asks the server to shrink a reviewed completion's image proof. Failures never
 * lose data: the original stays stored, and the admin gets a toast. On the
 * Workers free plan a big image can exceed the CPU limit; that shows up here as
 * a failed request.
 */
export async function shrinkProof(completionId: number, { announceSuccess = false } = {}): Promise<boolean> {
  try {
    const r = await api.admin.shrinkProof(completionId);
    if (r.result === 'shrunk') {
      if (announceSuccess) toast(`Image shrunk: ${formatBytes(r.bytesBefore)} → ${formatBytes(r.bytesAfter)}`, 'success');
      return true;
    }
    if (r.result === 'unchanged') {
      if (announceSuccess) toast('Image is already small, nothing to shrink', 'info');
      return true;
    }
    toast(`Couldn't shrink the image (it may be unreadable). The original (${formatBytes(r.bytesBefore)}) was kept.`, 'warning');
  } catch (err) {
    toast(
      `Couldn't shrink the image (${(err as Error).message}). The original was kept; you can retry or delete it from Storage.`,
      'warning',
    );
  }
  return false;
}
