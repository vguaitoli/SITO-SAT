import { supabase } from './supabase.js';
import { rimuoviPosizione } from './media-privacy.js';

export const TOUR_MEDIA_BUCKET = 'tour-media';
export const MEDIA_BATCH_LIMIT = 50;
export const MEDIA_FILE_LIMIT = 45 * 1024 * 1024;
const ACCEPTED_MEDIA = /^(image\/(?:jpeg|png|webp|heic)|video\/(?:mp4|quicktime|webm))$/i;

function safeName(name) {
  const extension = name.includes('.') ? '.' + name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  return extension || '.bin';
}

export function validateTourMedia(files) {
  if (!files.length) return '';
  if (files.length > MEDIA_BATCH_LIMIT) return `Scegli fino a ${MEDIA_BATCH_LIMIT} file alla volta.`;
  if (files.some(file => !ACCEPTED_MEDIA.test(file.type))) return 'Puoi caricare foto JPG, PNG, WebP o HEIC e video MP4, MOV o WebM.';
  if (files.some(file => file.size > MEDIA_FILE_LIMIT)) return 'Ogni file può pesare al massimo 45 MB.';
  return '';
}

export async function loadOnlineTourMedia(tourSlug) {
  if (!supabase) return [];
  const { data, error } = await supabase.from('sta_tour_media').select('*').eq('tour_slug', tourSlug).order('created_at', { ascending: false });
  if (error) throw error;
  const signed = await Promise.all(data.map(async item => {
    const { data: urlData, error: urlError } = await supabase.storage.from(TOUR_MEDIA_BUCKET).createSignedUrl(item.storage_path, 60 * 60);
    if (urlError) throw urlError;
    return { ...item, id: item.id, name: item.original_name, uploaderName: item.uploader_name || 'Partecipante STA', type: item.mime_type, url: urlData.signedUrl, remote: true };
  }));
  return signed;
}

/**
 * Carica i file uno alla volta, togliendo prima la posizione dalle foto.
 *
 * Ogni file ha il suo esito: un errore su un file non ferma gli altri, e chi
 * carica sa esattamente quali sono già nell'album e quali riprovare. Una foto
 * da cui non si riesce a togliere la posizione non viene caricata.
 *
 * @returns {Promise<{ uploaded: object[], failed: { file: File, reason: string }[] }>}
 */
export async function uploadOnlineTourMedia(tourSlug, userId, uploaderName, files, { client = supabase, prepare = rimuoviPosizione } = {}) {
  if (!client) throw new Error('Archivio online non disponibile.');
  const uploaded = [];
  const failed = [];
  for (const original of files) {
    let file;
    try {
      ({ file } = await prepare(original));
    } catch {
      failed.push({ file: original, reason: 'non è stato possibile togliere la posizione dalla foto' });
      continue;
    }
    const id = crypto.randomUUID();
    const storagePath = `${tourSlug}/${userId}/${id}${safeName(file.name)}`;
    try {
      const { error: uploadError } = await client.storage.from(TOUR_MEDIA_BUCKET).upload(storagePath, file, { contentType: file.type, upsert: false });
      if (uploadError) throw uploadError;
      const { data, error: recordError } = await client.from('sta_tour_media').insert({
        id, tour_slug: tourSlug, uploader_id: userId, storage_path: storagePath,
        original_name: file.name, uploader_name: uploaderName?.trim() || 'Partecipante STA', mime_type: file.type, size_bytes: file.size,
      }).select().single();
      if (recordError) {
        await client.storage.from(TOUR_MEDIA_BUCKET).remove([storagePath]);
        throw recordError;
      }
      uploaded.push(data);
    } catch (error) {
      failed.push({ file: original, reason: error?.message || 'caricamento non riuscito' });
    }
  }
  return { uploaded, failed };
}
