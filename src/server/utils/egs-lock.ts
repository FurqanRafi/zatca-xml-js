/**
 * Simple FIFO async mutex map keyed by string (e.g. egsId).
 *
 * Ensures concurrent in-process operations on the same EGS execute strictly
 * one at a time so two invoices can never receive duplicate ICV numbers or
 * read a stale Previous Invoice Hash (PIH).
 *
 * Note: Coordinates a single Node.js process only (appropriate for Sandbox JSON testing).
 */
export class KeyedMutex {
    private chains = new Map<string, Promise<void>>();

    async runExclusive<T>(key: string, task: () => Promise<T>): Promise<T> {
        const previous = this.chains.get(key) ?? Promise.resolve();

        let release!: () => void;
        const current = new Promise<void>((resolve) => {
            release = resolve;
        });

        const nextChain = previous.then(() => current);
        this.chains.set(key, nextChain);

        await previous;

        try {
            return await task();
        } finally {
            release();
            if (this.chains.get(key) === nextChain) {
                this.chains.delete(key);
            }
        }
    }
}

const egsMutex = new KeyedMutex();
const fileMutex = new KeyedMutex();

/**
 * Acquires an exclusive in-process lock for a specific EGS unit.
 */
export const withEgsLock = <T>(egsId: string, task: () => Promise<T>): Promise<T> => {
    return egsMutex.runExclusive(`egs:${egsId}`, task);
};

/**
 * Serializes read-modify-write operations on the underlying JSON storage file.
 */
export const withStorageFileLock = <T>(filePath: string, task: () => Promise<T>): Promise<T> => {
    return fileMutex.runExclusive(`file:${filePath}`, task);
};
