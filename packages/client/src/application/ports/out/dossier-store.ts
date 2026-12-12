import type { DossierFolder } from '../../../domain/dossier.js';

/** Where a dossier folder is read from (driven port). */
export interface DossierStore {
  /**
   * The entries under `apps/` and `shared/` and the files' front matter. A file that is wrong is a
   * problem of the answer; rejects with `DossierReadError` only if the folder can't be read.
   */
  load(path: string): Promise<DossierFolder>;
}
