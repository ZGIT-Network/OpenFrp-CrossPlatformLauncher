import { invoke } from '@tauri-apps/api/core'

export interface RequestLoginData {
  authorization_url: string
  request_uuid: string
}

export const argoRequestLogin = () =>
  invoke<RequestLoginData>('argo_request_login')

export const argoWaitAuthorization = (requestUuid: string) =>
  invoke<string>('argo_wait_authorization', { requestUuid })

export const argoCancelWait = (requestUuid: string) =>
  invoke<void>('argo_cancel_wait', { requestUuid })
