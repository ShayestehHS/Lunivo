export const host = { origins: ['http://127.0.0.1/*'] };
export const bookmarkPermission = { permissions: ['bookmarks'] };

export function endpoint(value) {
  if (typeof value !== 'string' || !/^http:\/\/127\.0\.0\.1:[0-9]{1,5}$/.test(value)) {
    throw new Error('Expected a loopback fixture origin');
  }
  return new URL(value).origin;
}

export function fixtureFetch(origin, path) {
  return fetch(origin + path, { redirect: 'error', credentials: 'omit', cache: 'no-store' });
}
