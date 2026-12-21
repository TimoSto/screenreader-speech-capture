/** The process of the supervised child service, for finding the windows of its browsers. */
export interface ServiceProcess {
  /**
   * The process id of the service while it is `running` (the root of its process tree, for
   * example to find the windows of the browsers it started), otherwise `null`.
   */
  pid(): number | null;
}
