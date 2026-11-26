export type ProjectInfo = {
  readonly displayName: string;
  readonly packageName: string;
  readonly zoteroMinimumVersion: string;
  readonly supportedZoteroMajor: number;
};

export const projectInfo: ProjectInfo = {
  displayName: "SideChat for Zotero",
  packageName: "zotero-sidechat",
  zoteroMinimumVersion: "8.0",
  supportedZoteroMajor: 8
};
