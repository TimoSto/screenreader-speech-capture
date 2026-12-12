import type { DossierReport } from '../../../domain/dossier.js';

/** Check a company dossier repo (docs/usage/dossiers.md#validate). */
export interface ValidateDossier {
  /**
   * Every problem of the repo at `path`. Rejects with `DossierReadError` if it can't be read.
   */
  validate(path: string): Promise<DossierReport>;
}
