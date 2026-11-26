import type { TranslationCredentials } from "../translation/baidu.js";

type Login = {
  username: string;
  password: string;
  init(
    origin: string,
    form: null,
    realm: string,
    username: string,
    password: string,
    userField: string,
    passwordField: string
  ): void;
};
export type CredentialHost = {
  Services: {
    logins: {
      findLogins(origin: string, form: null, realm: string): Login[];
      addLoginAsync(login: Login): Promise<unknown>;
      modifyLogin(oldLogin: Login, newLogin: Login): void;
    };
  };
  Components: {
    classes: Record<string, { createInstance(iface: unknown): Login }>;
    interfaces: { nsILoginInfo: unknown };
  };
};
const origin = "chrome://zotero-ai-explain";
const defaultRealm = "Baidu translation API";
/** Native login storage keeps the API key out of ordinary preferences and exported logs. */
export function translationCredentials(host: CredentialHost, realm = defaultRealm) {
  const find = (): Login | undefined => host.Services.logins.findLogins(origin, null, realm)[0];
  return {
    load(): TranslationCredentials | null {
      const login = find();
      return login ? { appid: login.username, key: login.password } : null;
    },
    async save(value: TranslationCredentials): Promise<void> {
      const factory = host.Components.classes["@mozilla.org/login-manager/loginInfo;1"];
      if (!factory) throw new Error("无法访问本地密钥存储。");
      const login = factory.createInstance(host.Components.interfaces.nsILoginInfo);
      login.init(origin, null, realm, value.appid, value.key, "", "");
      const old = find();
      if (old) host.Services.logins.modifyLogin(old, login);
      else await host.Services.logins.addLoginAsync(login);
    }
  };
}
