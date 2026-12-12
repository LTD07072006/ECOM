import { registerDictionary } from "./index";
import { ja } from "./ja";
import { ko } from "./ko";
import { zhHans } from "./zh-hans";
import { zhHant } from "./zh-hant";

// Server rendering translates every locale synchronously. Registering the
// on-demand dictionaries here keeps them out of the client shell chunks.
registerDictionary("ja", ja);
registerDictionary("ko", ko);
registerDictionary("zh-Hans", zhHans);
registerDictionary("zh-Hant", zhHant);
