import { supabase } from './supabase'

export const MAX_LOGO_BYTES = 1024 * 1024
export const LOGO_ACCEPT = 'image/png,image/jpeg,image/webp,image/svg+xml'

/** Envia o logo para o Storage (pasta do estabelecimento) e devolve o caminho. */
export async function uploadLogo(establishmentId: string, file: File): Promise<string> {
  if (file.size > MAX_LOGO_BYTES) throw new Error('O logo deve ter no máximo 1 MB.')
  if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) throw new Error('Use uma imagem PNG, JPG, WEBP ou SVG.')
  const ext = file.name.split('.').pop()?.toLowerCase() || 'png'
  const path = `${establishmentId}/logo-${Date.now()}.${ext}`
  const { error } = await supabase.storage.from('logos').upload(path, file, { upsert: false, contentType: file.type })
  if (error) throw new Error('Não foi possível enviar o logo. Tente de novo.')
  return path
}
