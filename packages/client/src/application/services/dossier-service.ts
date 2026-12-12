import { checkDossier, type DossierReport } from '../../domain/dossier.js';
import type { ValidateDossier } from '../ports/in/validate-dossier.js';
import type { DossierStore } from '../ports/out/dossier-store.js';

export class DossierService implements ValidateDossier {
  readonly #store: DossierStore;

  constructor(deps: { store: DossierStore }) {
    this.#store = deps.store;
  }

  async validate(path: string): Promise<DossierReport> {
    return checkDossier(await this.#store.load(path));
  }
}
