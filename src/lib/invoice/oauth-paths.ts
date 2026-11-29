// Client-safe (no imports): the two addresses of connecting a Paraşüt
// account, shared by the button in the browser and the server's rules
// (oauth-core.ts), so they cannot drift apart.

/** Where "Paraşüt hesabını bağla" posts (parasut/baglan/route.ts). */
export const PARASUT_CONNECT_PATH = "/admin/faturalar/parasut/baglan";

/**
 * Where Paraşüt sends the admin back (parasut/geri/route.ts). DevHub's
 * "Redirect URL" is the site's address plus this path, letter for letter.
 */
export const PARASUT_CALLBACK_PATH = "/admin/faturalar/parasut/geri";
