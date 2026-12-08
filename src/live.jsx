import { createContext, useContext } from 'react';

export const LiveContext = createContext(0);

export function useLiveVersion() {
  return useContext(LiveContext);
}
