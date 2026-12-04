import { io, type Socket } from 'socket.io-client';

import { getStoredToken } from './api';

export function createNamespaceSocket(
  namespace: '/staff' | '/donor' | '/display' | '/emergency' | '/inventory' | '/hospital',
  authExtra: Record<string, string> = {},
): Socket {
  const token = getStoredToken();
  return io(namespace, {
    transports: ['websocket', 'polling'],
    auth: {
      ...(token ? { token } : {}),
      ...authExtra,
    },
  });
}
