-- Unfinished WhatsApp chats (owner, 2026-12-09; docs/WHATSAPP_LEADS_PHASE_PLAN.md section 4, U1-U9). A chat that started
-- ordering and had no message for 30 minutes, without an order, a lead, CANCEL, STOP or "talk to a person", is sent by
-- the bot as a lead with reason 'unfinished' and the step it reached. One card per phone per India day (U3, checked by
-- the app under the leads' lock). Every lead and chat may also carry the WhatsApp account name (U9).
-- Approved by the owner 2026-12-09. Still SELECT + INSERT only for order_app; existing rows unchanged (stage and
-- profile_name empty). Backward-compatible: older code ignores the new columns and never sends 'unfinished'.

alter table order_capture.whatsapp_leads drop constraint whatsapp_leads_reason_check;
alter table order_capture.whatsapp_leads add constraint whatsapp_leads_reason_check
  check (reason in ('new_number', 'switched_off', 'product_not_offered', 'over_limit', 'sales_unreachable', 'ordering_off', 'other', 'unfinished'));

-- how far an unfinished chat got: said hi only / picked products / giving name and address / at the summary, no YES
alter table order_capture.whatsapp_leads add column stage text
  check (stage is null or stage in ('hi', 'products', 'details', 'summary'));
alter table order_capture.whatsapp_leads add constraint whatsapp_leads_stage_only_unfinished
  check ((reason = 'unfinished') = (stage is not null));

-- the WhatsApp account name Twilio sends (ProfileName); the typed name still comes first on screen
alter table order_capture.whatsapp_leads add column profile_name text
  check (profile_name is null or char_length(profile_name) between 1 and 100);
