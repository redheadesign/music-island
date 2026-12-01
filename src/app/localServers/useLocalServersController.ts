import { useCallback, useEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import type { LocalServer } from '../../shared/lib/localServerTypes'

const POLL_INTERVAL_MS = 3_000
const NO_SERVERS: LocalServer[] = []

function sameServers(current: LocalServer[], next: LocalServer[]): boolean {
  return current.length === next.length && current.every((server, index) => {
    const nextServer = next[index]
    return server.id === nextServer.id
      && server.pid === nextServer.pid
      && server.host === nextServer.host
      && server.port === nextServer.port
      && server.processName === nextServer.processName
      && server.canStop === nextServer.canStop
  })
}

export interface LocalServersController {
  initialScanPending?: boolean
  servers: LocalServer[]
  open: (server: LocalServer) => Promise<void>
  stop: (server: LocalServer) => Promise<void>
  stopAll: (servers: readonly LocalServer[]) => Promise<void>
}

export function useLocalServersController(enabled: boolean, polling = enabled): LocalServersController {
  const [servers, setServers] = useState<LocalServer[] | null>(null)
  const scanRevision = useRef(0)

  useEffect(() => {
    if (!enabled || !('__TAURI_INTERNALS__' in window)) {
      setServers(null)
      return
    }
    if (!polling) {
      // Reopening during a polling interval can use the previous geometry while refreshing.
      const expiry = window.setTimeout(() => setServers(null), POLL_INTERVAL_MS)
      return () => window.clearTimeout(expiry)
    }

    let active = true
    let timer: number | undefined
    const poll = async () => {
      const revision = scanRevision.current
      const next = await invoke<LocalServer[]>('list_local_servers').catch(() => NO_SERVERS)
      if (!active) return
      if (revision === scanRevision.current) setServers((current) => current && sameServers(current, next) ? current : next)
      timer = window.setTimeout(poll, POLL_INTERVAL_MS)
    }
    void poll()

    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [enabled, polling])

  const open = useCallback(async (server: LocalServer) => {
    await invoke('open_local_server', { id: server.id })
  }, [])

  const stop = useCallback(async (server: LocalServer) => {
    await invoke('stop_local_server', { id: server.id })
    scanRevision.current += 1
    setServers((current) => current?.filter((row) => row.pid !== server.pid) ?? null)
  }, [])

  const stopAll = useCallback(async (servers: readonly LocalServer[]) => {
    const processes = new Map<number, LocalServer>()
    for (const server of servers) {
      if (!processes.has(server.pid)) processes.set(server.pid, server)
    }
    const results = await Promise.allSettled(Array.from(processes.values(), stop))
    if (results.some((result) => result.status === 'rejected')) {
      throw new Error('Some local servers could not be stopped')
    }
  }, [stop])

  return {
    initialScanPending: enabled && servers === null && '__TAURI_INTERNALS__' in window,
    servers: enabled && servers ? servers : NO_SERVERS,
    open, stop, stopAll,
  }
}
