import { SharedClient } from "@/hooks/use-rpc2"
import { getKomariNodes, komariToNezhaWebsocketResponse } from "@/lib/utils"
import { NezhaWebsocketResponse } from "@/types/nezha-api"
import React, { useEffect, useRef, useState } from "react"

import { WebSocketContext, WebSocketContextType } from "./websocket-context"

interface WebSocketProviderProps {
  url: string
  children: React.ReactNode
}

export const WebSocketProvider: React.FC<WebSocketProviderProps> = ({ url, children }) => {
  const [lastMessage, setLastMessage] = useState<NezhaWebsocketResponse | null>(null)
  const [messageHistory, setMessageHistory] = useState<NezhaWebsocketResponse[]>([]) // 新增历史消息状态
  const [connected, setConnected] = useState(false)
  const [needReconnect, setNeedReconnect] = useState(false)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const inFlightRef = useRef(false)

  const getData = () => {
    if (inFlightRef.current) return Promise.resolve()
    inFlightRef.current = true
    const rpc2 = SharedClient()
    return rpc2
      .call("common:getNodesLatestStatus")
      .then((res) => {
        const nzwsres = komariToNezhaWebsocketResponse(res)
        setLastMessage(nzwsres)
        setMessageHistory((prev) => {
          const updated = [nzwsres, ...prev]
          return updated.slice(0, 30)
        })
      })
      .catch((err) => {
        // 单次失败不影响后续轮询;不向上抛出避免变成未处理的 Promise rejection
        console.warn("getNodesLatestStatus 失败,等待下一轮:", err?.message || err)
      })
      .finally(() => {
        inFlightRef.current = false
      })
  }

  useEffect(() => {
    getKomariNodes() // 尝试缓存
    getData().then(() => {
      setConnected(true)
    })

    const startPolling = () => {
      if (intervalRef.current) return
      intervalRef.current = setInterval(() => {
        getData()
      }, 2000)
    }

    const stopPolling = () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
    }

    // 标签页隐藏时暂停轮询，切回时立即刷新一次再恢复
    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopPolling()
      } else {
        getData()
        startPolling()
      }
    }

    if (!document.hidden) startPolling()
    document.addEventListener("visibilitychange", handleVisibilityChange)

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange)
      stopPolling()
    }
  }, [])

  const cleanup = () => {
    return
    // 使用RPC2自动管理
    // if (ws.current) {
    //   // 移除所有事件监听器
    //   ws.current.onopen = null
    //   ws.current.onclose = null
    //   ws.current.onmessage = null
    //   ws.current.onerror = null

    //   if (ws.current.readyState === WebSocket.OPEN || ws.current.readyState === WebSocket.CONNECTING) {
    //     ws.current.close()
    //   }
    //   ws.current = null
    // }
    // if (reconnectTimeout.current) {
    //   clearTimeout(reconnectTimeout.current)
    //   reconnectTimeout.current = null
    // }
    // setConnected(false)
  }

  const connect = () => {
    return
    // 使用RPC2自动管理
    // if (isConnecting.current) {
    //   console.log("Connection already in progress")
    //   return
    // }

    // cleanup()
    // isConnecting.current = true

    // try {
    //   const wsUrl = new URL(url, window.location.origin)
    //   wsUrl.protocol = wsUrl.protocol.replace("http", "ws")

    //   ws.current = new WebSocket(wsUrl.toString())

    //   ws.current.onopen = () => {
    //     console.log("WebSocket connected")
    //     setConnected(true)
    //     reconnectAttempts.current = 0
    //     isConnecting.current = false
    //   }

    //   ws.current.onclose = () => {
    //     console.log("WebSocket disconnected")
    //     setConnected(false)
    //     ws.current = null
    //     isConnecting.current = false

    //     if (reconnectAttempts.current < maxReconnectAttempts) {
    //       reconnectTimeout.current = setTimeout(() => {
    //         reconnectAttempts.current++
    //         connect()
    //       }, 3000)
    //     }
    //   }

    //   ws.current.onmessage = (event) => {
    //     const newMessage = { data: event.data }
    //     setLastMessage(newMessage)
    //     // 更新历史消息，保持最新的30条记录
    //     setMessageHistory((prev) => {
    //       const updated = [newMessage, ...prev]
    //       return updated.slice(0, 30)
    //     })
    //   }

    //   ws.current.onerror = (error) => {
    //     console.error("WebSocket error:", error)
    //     isConnecting.current = false
    //   }
    // } catch (error) {
    //   console.error("WebSocket connection error:", error)
    //   isConnecting.current = false
    // }
  }

  const reconnect = () => {
    return
    // 使用RPC2自动管理
    // reconnectAttempts.current = 0
    // // 等待一个小延时确保清理完成
    // cleanup()
    // setTimeout(() => {
    //   connect()
    // }, 1000)
  }

  useEffect(() => {
    connect()

    // 添加页面卸载事件监听
    const handleBeforeUnload = () => {
      cleanup()
    }

    window.addEventListener("beforeunload", handleBeforeUnload)

    return () => {
      cleanup()
      window.removeEventListener("beforeunload", handleBeforeUnload)
    }
  }, [url])

  const contextValue: WebSocketContextType = {
    lastMessage,
    connected,
    messageHistory,
    reconnect,
    needReconnect,
    setNeedReconnect,
  }

  return <WebSocketContext.Provider value={contextValue}>{children}</WebSocketContext.Provider>
}
