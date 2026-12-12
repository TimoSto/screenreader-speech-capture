import type { DossierReport } from '../../../domain/dossier.js';

/** Check a dossier folder (docs/usage/dossiers.md#validate). */
export interface ValidateDossier {
  /**
   * Every problem of the folder at `path`. Rejects with `DossierReadError` if it can't be read.
   */
  validate(path: string): Promise<DossierReport>;
}
