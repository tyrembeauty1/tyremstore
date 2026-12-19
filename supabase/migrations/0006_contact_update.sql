-- Contact details: email (text), Instagram and WhatsApp (icons). TikTok removed. Instagram is @tyrembeauty_.
-- Idempotent. The Instagram handle/link are only replaced if they still hold the old starter value, so anything you edited yourself is kept.
update public.settings
set value = (value - 'tiktok' - 'tiktok_handle')
  || case when value->>'instagram_handle' in ('@tyrembeauty','') or value->>'instagram_handle' is null
          then jsonb_build_object('instagram_handle','@tyrembeauty_','instagram','https://www.instagram.com/tyrembeauty_')
          else '{}'::jsonb end
where key = 'contact';
