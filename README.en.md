# 🔨 BB Comic Forge

[Русский](README.md) · **English** · [Changelog](CHANGELOG.md#english)

![2.1.0](https://img.shields.io/badge/version-2.1.0-258783) ![SillyTavern](https://img.shields.io/badge/SillyTavern-extension-394457) ![Comics and illustrations](https://img.shields.io/badge/comics-%2B%20illustrations-c27635)

**BB Comic Forge** turns a **SillyTavern** chat scene into a comic or a standalone illustration. Open the workshop to choose a moment from the recent conversation, or use the button on a message to illustrate it directly.

In either mode, you can draft with AI or describe the scene yourself, edit characters and dialogue, choose a style, and review the prompt before generating an image.

The interface is in Russian. This guide keeps the on-screen button labels so you can find them in the editor.

[Install](#install) · [Quick start](#start) · [Illustrations](#illustration) · [Comics](#comics) · [Formats](#formats) · [Presets](#library) · [Connections](#connections) · [Wardrobe](#wardrobe) · [FAQ](#faq)

![Comic Forge with the scene draft and three panels of The Last Tram](docs/images/comic.png)

*These mockups use Comic Forge components and sample data. The artwork was created separately for this guide.*

<details>
<summary>Four more previews — illustration, library, wardrobe, and chat message</summary>

![Mira’s portrait in the illustration editor](docs/images/illustration.png)

![Built-in and custom comic presets](docs/images/library.png)

![Mira’s jacket, headphones, and hairstyle in the wardrobe](docs/images/wardrobe.png)

![The finished page in a chat message from Mira](docs/images/chat.png)

</details>

## ✨ Features

| Area | Capabilities |
| --- | --- |
| 📝 **Drafting** | AI drafts from the chat, character card, and user persona; edit the scene, character lock, panels, dialogue, SFX, and insets |
| 🎨 **Generation** | Generate panels separately or a whole page as one image; up to 6 panels and 6 concurrent requests |
| 🧩 **Presets** | One library for generation presets, text styles, NAI tags, and page layouts. Import and export comic presets as `*.bbcf-preset.json` files |
| 🖼️ **Visual references** | Character, NPC, and user references; a shared wardrobe library with outfits selected separately for each chat |
| 🔎 **Review** | Inspect the final image prompt, regenerate a panel, enlarge a page, export PNG, and send to chat |
| 📚 **History** | Up to 24 saved comics and illustrations in total. The workshop shows entries for the current chat |
| 📱 **Mobile layout** | A centered full-screen workshop, separate editor/result tabs, and a single-column preset library |
| ⚡ **Automation** | Optional sequence after a character reply: AI draft → generation → send the finished comic to chat |

<a name="install"></a>

## 📦 Installation and updates

1. Open SillyTavern.
2. Go to **Extensions → Install extension**.
3. Enter this repository URL:

   ```text
   https://github.com/maxkara14/BB-Comic-Forge
   ```

4. Reload SillyTavern.
5. Open **Extensions → BB Comic Forge** and configure your connections.

Neither sillyimages nor SLAYimages is required.

**Updating from 2.0.1.** Update **BB Comic Forge** in SillyTavern’s installed extensions list, then reload the page. Check your selected connection in the Forge. Older Danbooru presets open in hybrid mode to preserve dialogue. If a draft is missing, [check older profiles](#restore) before starting a new one.

<a name="start"></a>

## 🚀 Quick start

1. Open **Connections → Images** (`Подключения → Изображения`). Choose an API type and enter the server address, key and model. Use ↻ to load models.
2. In **Draft** (`Черновик`), choose the current SillyTavern model, a SillyTavern profile or a separate OpenAI Chat or Gemini endpoint.
3. In **Draft settings** (`Настройки черновика`), set the context length and instructions for each mode. External connections also support temperature here.
4. Click **Открыть Кузницу** and choose a mode. Try **Кино · текст** for a first illustration or **Кино · 3 панели** for a comic.
5. Click **Черновик из чата** or describe the scene manually. Review the cast, framing or layout, and dialogue.
6. Check the model, size and reference count in the summary. Click **Создать иллюстрацию** or **Сгенерировать страницу**.
7. Send the result to chat or save it as PNG.

On phones, the editor and result have separate tabs so the long form does not compete with the preview for screen space.

### Choosing a connection for a preset

- **For this job only.** Choose a preset, then switch connections at the top of the Forge. This lets you try another model without changing the preset or global defaults.
- **For future jobs.** Select an image profile under **Настроить → Привязка подключения**. Click **Сохранить как…** to create a copy or **Обновить** to update your own preset. **Без привязки** uses the default connection.
- **When saving a copy.** If the preset is linked to A and you temporarily select B, the copy keeps A and the current job stays on B. If A does not support the illustration size, the Forge asks you to change the size or binding before saving.

Each chat remembers the preset selected in its manual comic draft. New chats and older drafts without a preset ID start with the default connection. Temporary overrides are never saved. Automatic mode uses the global draft instructions.

<a name="illustration"></a>

## 🖼️ Illustration

Click the image icon on a character or user message to open the workshop directly in **Иллюстрация** (Illustration) mode. Opening the editor makes no generation requests.

Opening the illustration editor normally lets AI pick a moment from the last N messages, using the draft context setting. The message shortcut pins that moment and uses earlier context for continuity. **Своё описание** excludes chat text and is the default when N is zero.

Pick a preset, framing and aspect ratio. Use **Черновик из чата** to inspect and edit the draft first or **Создать иллюстрацию** to generate immediately. **Реплики** accepts manual dialogue such as `1|speech|top-left|Mira|Hello!` or AI suggestions when drafting. The image model renders lettering, so changes after generation require a new image.

An illustration preset saves the draft instruction, format, style, framing, ratio and negative prompt. Scene text, cast and dialogue stay in the draft. The illustration default instruction is separate from the comic prompt. Additional ratios such as 3:4 require compatible endpoints to accept the requested dimensions. Classic GPT Image retains 1:1, 2:3 and 3:2.

Each chat has separate comic and illustration drafts. Opening another message shows empty description and direction fields. Return to the previous message to resume your work. The first edit or a successful AI draft replaces the saved illustration draft. Both modes share references, wardrobe, history and connections. Illustration and comic sizes are independent. Automatic generation still creates comics.

Both editors ask AI for English scene and character descriptions and Russian dialogue by default. Review appearance details under **Персонажи и референсы**. Click **Скорректировать** for illustrations or **Скорректировать черновик** for comics to open the revision field. Only **Применить правки** sends those instructions.

Edit the illustration template under **Настройки черновика → Иллюстрация · инструкция** or **Настроить → Инструкция черновика** in the Forge. Macros determine which values Comic Forge includes in the draft request. Omitted fields stay out. For compatibility, a short instruction without macros supplements the default template with its full context.

| Macros | Values |
|---|---|
| `{{recent_chat}}`, `{{selected_message}}` | Recent messages and the pinned moment. History stops before that moment. Both are empty in manual mode. |
| `{{character_lock}}`, `{{user_persona}}`, `{{character_context}}` | Appearance notes, user persona and the character card's name, description, personality and scenario. |
| `{{current_scene}}`, `{{user_direction}}` | Current scene and revision instructions. |
| `{{source_rule}}`, `{{framing}}`, `{{aspect_ratio}}` | Moment selection rule, framing and aspect ratio. `{{panel_count}}` is 1 for illustrations. |
| `{{format_rules}}`, `{{dialogue_rules}}` | Shot description and dialogue rules. Tag conversion runs separately. |

<a name="comics"></a>

## 📖 Comics

Start with **Кино · 3 панели** and describe three moments in one scene. For example, show a tram above the bay, then Mira at the window, then a paper crane landing in her hand. Use **Панели и вставки** to plan each shot.

Open **Настроить → Режим генерации** (Configure → Generation mode) and choose how to render the page.

- **Вся страница сразу** (Whole page). The model composes and draws all panels in one request.
- **По одной панели** (One panel at a time). Each shot gets its own request. Regenerate one panel and keep the others.

**Default page** provides the starting settings for new drafts and automatic generation: mode, sending to chat, panel count, layout, style, character lock, panel plan, dialogue, insets, SFX, and additional prompts.

Changes within a chat override only the fields you edit. For example, you can change the layout for the current scene while leaving the other fields linked to the defaults.

Draft sets support recurring scenarios such as action, quiet dialogue, vertical webtoons, or detailed anime drafts. They do not store the current scene and can be used across chats.

### Aspect ratio, page layout, and resolution

Use **Пропорции** (Aspect ratio) for an illustration and **Макет страницы** (Page layout) for a comic. You can change the panel count separately. **Разрешение** applies to one illustration, a whole page or each panel depending on the mode. Changes stay in the draft. Save a preset to reuse them. The **↶** arrow restores one value from the preset or defaults and keeps other edits.

- OpenAI-compatible Images with **Из Кузницы** supports standard dimensions, 1K, 2K, 4K and **Своё…**. For example, 3:4 at 2K requests 1536×2048. The chain button links width and height in custom mode. The server must accept the requested dimensions.
- Gemini / Nano Banana can request up to 8K on supported models such as Nano Banana 3. Grok offers 1K and 2K. GPT Image 2/2.5 enforces pixel limits.
- If the preset is incompatible, choose another resolution or connection. **По умолчанию** uses standard dimensions for the selected ratio or the connection default.

<a name="formats"></a>

## 🎨 Prompt format and tag converter

Choose a default format and converter under **Подключения → Изображения** and save the image profile. Override either in the Forge for a single draft.

- **Текст** uses prose and dialogue.
- **Danbooru** sends only tags in the prompt. Dialogue, sound effects, negative prompts and prose instructions stay in the editor. Reference images can still be attached. Use panel generation for precise separation. Single-page generation combines all panel tags.
- **Гибридный** combines tags with prose and dialogue. Existing Danbooru drafts and presets open in this mode.

Click **Собрать теги** or generate an image. If tags are missing, the Forge makes one separate text-model request for all panels. Edit the tag groups for style, appearance, clothing, action, environment and composition. Subsequent generations reuse the saved tags. After edits, choose **Обновить теги** to rebuild or **Оставить мои** to keep them.

Edit the instructions under **Настройки черновика → Преобразование в теги**, click **Сохранить как…** and select the new preset. The Forge appends the JSON schema. The macros `{{scene}}`, `{{character_lock}}`, `{{panel_notes}}`, `{{framing}}` and `{{style_tags}}` supply draft fields. Built-in presets also pass descriptions of enabled references via `{{references}}` and equipped items via `{{wardrobe}}` when wardrobe descriptions are enabled. Remove a macro to omit that input. The conversion request excludes photos and chat history.

Both editors share **Пресеты → Стили → Теги NAI** (Presets → Styles → NAI tags). **Из пресета** marks tags from an illustration preset. To edit them independently, select the style, enter a name, and click **Сохранить как отдельный стиль** (Save as a separate style). For custom tags, use **Сохранить как новый** (Save as new). Use **Обновить** to update your own library style. Existing drafts keep their copy of the tags.

<a name="library"></a>

## 📚 Preset library

Open **Пресеты** (Presets) in the Forge toolbar. The library starts in the current editor mode.

- **Пресеты генерации** (Generation presets). Switch between **Иллюстрации** (Illustrations) and **Комиксы** (Comics) to browse both collections. To apply a preset, open the matching editor mode.
- **Стили** (Styles). Choose **Текстовые** for written style descriptions or **Теги NAI** for tag sets. If your prompt uses tags, the Forge asks for confirmation before switching to a text prompt.
- **Макеты** (Layouts). Inspect panel ratios and page descriptions. You can apply layouts in comic mode.

In either editor, open **Настроить → Каталог стилей и макетов** (Configure → Style and layout catalog) to find or save styles and layouts without leaving your draft. For example, you can save a comic layout while working on an illustration. The current frame keeps its aspect ratio.

Use **⋯** next to the preset name or on its library card to duplicate any preset. You can also rename your own presets or delete them after confirmation. Deleting only the preset keeps scenes intact and switches linked drafts to **Текущие настройки** (Current settings). Styles and layouts stay in the library.

Choose 2, 4, or 6 columns on desktop. Phones show one column and retain your desktop preference.

If the chat changes while the preset library is open, reopen the library to apply a preset in the current chat.

### Portable comic presets

Export creates a versioned `*.bbcf-preset.json` file containing:

- generation mode, sending behavior, and panel count;
- the selected style's full prompt;
- the full layout, including pacing and aspect ratios;
- the AI drafting prompt;
- additional instructions and a negative prompt;
- optional recommendations for API type, model, size, and quality.

Portable files exclude API keys, endpoints, connection profiles, the current scene, characters, panels, dialogue, insets, SFX, references, and wardrobe items. Before import, Comic Forge previews the contents and offers to add the preset to the library or add and apply it immediately.

Under **Пресеты генерации → Комиксы**, use search or filter by **Мои** (Mine) and **Импортированные** (Imported). To export a built-in preset, first make a copy with **⋯ → Дублировать** (Duplicate).

After applying a draft preset, the selected style and layout names are refreshed in the editor and settings summary. The deletion dialog lists the linked saved style and layout and where they are used. Delete only the preset to retain these library items, or explicitly delete it together with them. Combined deletion switches affected settings, other presets and saved drafts to the default style and layout while preserving scenes, dialogue and references. Cancel changes nothing. Direct deletion of a style or layout shows every affected reference before confirmation.

<a name="connections"></a>

## 🔌 Connections

### Image generation

Choose **Текст** (text), **Danbooru** (tags), or **Гибридный** (hybrid) to control the prompt content. Image input and size support depend on the model and server.

| Connection | Reference input | Size controls |
|---|---|---|
| Gemini / Nano Banana | Images alongside text | Aspect ratio and resolution in `imageConfig`, up to 8K on supported models |
| OpenAI Chat Completions | `image_url` message parts. Requires image output | Aspect ratio and size in the prompt text |
| OpenAI Images | `images/edits` with images or `images/generations` without them | Depends on API mode. Compatible endpoints can receive exact dimensions, `auto`, or no `size` field |
| Naistera | Labeled `reference_images` | `aspect_ratio` with the model and preset selected in the profile |

Save multiple profiles to switch between providers, endpoints, keys, models, and related settings. Connecting loads model suggestions from the provider when available; built-in names serve as fallback suggestions, and you can always enter a model manually. Naistera uses a built-in list. A model listing does not guarantee image-generation support.

Click **Model** to open suggestions; typing filters the entire list. Selecting a suggestion or pressing Enter applies the model, including a manually entered ID. Escape or leaving the field cancels search and restores the current model; search text is never saved as the model name.

OpenAI Images uses `images/generations` without references and `images/edits` when reference images are attached. If a compatible service explicitly reports that the edit endpoint or image input is unsupported, **Comic Forge retries without files**, retaining textual descriptions of references and clothing in the prompt.

For OpenAI Images, under **Image parameters → Model parameters** (labelled “Параметры модели”), select the API format and save it in the connection profile:

- **OpenAI-compatible** supports three size policies (see below). If your NAI proxy requires exact dimensions, choose **Из Кузницы**, then select **13:19** under **Пропорции** and **По умолчанию** under **Разрешение** for 832×1216. For comics, choose **832×1216 · NAI** under **Размер комикса, пикс.** in connection settings. This applies to each separately generated panel or the whole page for a single request. A landscape option of 1216×832 is also available. The proxy must support the requested size.
- **GPT Image 1 / 1.5 / Mini** offers standard sizes and `auto`, `low`, `medium`, `high` quality.
- **GPT Image 2 / 2.5** maps resolution and aspect ratio to `size`. The 2.5 mode also offers `xhigh` and `max`. An optional exact size such as `2560x1440` overrides the resolution and ratio presets.
- **Grok Imagine Image 2.0** sends `resolution: 1k/2k`, `aspect_ratio`, and `auto`, `low`, `medium` quality. References go to `/images/edits` as JSON: `image` for one source, `images` for multiple sources. Up to five images total, including wardrobe images; errors never trigger a reference-free retry in Grok mode.

**Передача размера** applies to both modes with OpenAI-compatible Images.

| Option | What the server receives |
|---|---|
| Из Кузницы | The illustration size or the **Размер комикса, пикс.** setting for comics |
| Авто · size = auto | The `size` field set to `auto` regardless of editor dimensions |
| Не передавать size | A request without the `size` field. Use this if your proxy rejects the field with `does not support size` |

The server chooses the resolution in the last two cases. Save separate profiles for proxies with different requirements.

GPT 2/2.5 presets target a longest edge of 1024/2048/3840 px, rounded to multiples of 16. The 1K preset can grow to meet the minimum pixel count. GPT limits: each edge up to 3840 px, ratios between 1:3 and 3:1, and 655,360–8,294,400 total pixels. Automatic 4K dimensions are reduced to fit the pixel cap, preserving the aspect ratio within rounding to multiples of 16. Outputs above 3,686,400 pixels are experimental. Invalid dimensions are rejected before the API request. GPT references remain multipart file uploads, up to 16 images.

Select the mode manually because proxy model names may be aliases. Support for these parameters and reference formats on a particular proxy, including DDT, requires verification; vendor-specific fields do not leak into other modes.

If a Grok proxy returns HTTP 400 requiring `images[].image_url`, Comic Forge retries the same `/images/edits` endpoint once with `images: [{ image_url: "data:…" }]`. All references, the prompt, resolution, aspect ratio, and quality are preserved. Other errors do not trigger this retry.

For every provider, `[BB Comic Forge] Image request` in the browser console lists the API type, request mode, panel number, counts and ordered image roles: `character`, `style`, `wardrobe`, and `previous`. `Image response received` records a response; `Image request failed` records a request error. `Reference image skipped` indicates a loading failure, and `text-only-fallback` indicates an OpenAI Images retry without images. Logs omit keys, prompts, images and file paths. They confirm the extension's submitted request contents, not whether the model or proxy used those images.

### AI drafting

**Draft from chat** makes a fresh text request every time. During assembly, the same button becomes **Cancel** (`Отменить`); cancellation preserves the previous draft and ignores late replies. To focus on another moment, use **Revise draft** (`Скорректировать черновик`), enter a request such as “Use the fight at the end; skip the conversation,” and **Apply changes** (`Применить правки`). The model receives the current draft and chat context; image generation remains separate. Errors, incomplete replies or cancellation preserve the draft and revision request. **Cancel request** stops waiting for the revision; late replies are ignored.

When drafting or revising a comic, the AI must return exactly one description per panel. If the count differs, the workshop keeps your previous draft and reports the expected and received counts.

**Clear** removes the scene, character descriptions, panel plan, dialogue, inserts and SFX while retaining the title, page settings and references. **Restore draft** (`Вернуть черновик`) undoes the last clear until you edit cleared fields, successfully assemble another draft, close the window or switch chats. Clearing alone does not guarantee a different scene selection. After clearing, `{{character_lock}}` no longer falls back to the profile description.

The draft can be written by:

- the current SillyTavern model;
- a selected SillyTavern connection profile;
- a separate OpenAI-compatible chat endpoint;
- a separate Gemini-compatible endpoint.

Draft connection profiles are shared across chats. Selecting one restores its connection mode, endpoint, key, model, temperature, and selected SillyTavern profile. Editing fields does not overwrite the saved profile until you explicitly update it.

Enter a separate API key if the draft server uses a different scheme, host, or port. Comic Forge reuses the image key only on the same origin.

### Saving image and draft connection profiles

Use the gear next to the profile selector. With SillyTavern, open **Профили Кузницы** first. “Configured” means the required fields are filled in. Checking image connectivity requests the model list. Naistera only validates fields locally. The draft check sends a short text request that may incur a charge.

Both tabs use the same actions:

- **Update selected** (`Обновить выбранный`): overwrite the selected profile with the current settings.
- **Save as new…** (`Сохранить как новый…`): enter a name and create a separate profile, keeping the original.
- **Delete profile…** (`Удалить профиль…`): confirm deletion of the selected saved entry. The current connection settings remain in place.

Update and delete are disabled when no saved profile is selected. Cancelling the name or deletion dialog leaves the saved profiles unchanged.

<a name="wardrobe"></a>

## 🖼️ References and wardrobe

In either editor open **Персонажи и референсы → Референсы**. **Персонажи** edits this chat’s character references. **Рисовка** edits shared rendering examples. **Готово** uploads new files and applies changes. Close or press Esc to discard pending edits.

Regular character, NPC, and user references belong to the current context. Upload them or paste them from the clipboard, and optionally add names and text descriptions for providers without image input.

**Rendering** (`Рисовка`) is part of the shared **Characters and references** (`Персонажи и референсы`) settings section alongside characters and wardrobe. Examples appear as compact rows; click an example to expand its fields. Upload or paste up to three examples, describe the features to transfer and disable examples individually. They are shared across chats and excluded from portable presets. Separate instructions transfer linework, color, shading and texture; character identity, clothing, story and layout come from their respective references and the draft. Appearance and wardrobe references do not define rendering style; rendering examples do not define identity or clothing. Disable previous examples when changing rendering styles.

The wardrobe library is shared, while equipped items are saved separately for each character/chat context. Describe, tag, and edit items, then apply a complete outfit or select items by category.

The editor uploads the new photo to SillyTavern for preview. **Сохранить** saves the photo and fields together. **Отмена** keeps the previous photo. The uploaded file may remain in storage.

Comic Forge does not independently truncate the active reference list. It sends all successfully loaded, enabled images; the model and provider determine the actual limit.

Files are stored in SillyTavern under `/user/images/bbcf_refs`. **Restore** can recover wardrobe images into the library when the files still exist but their library entries have been lost.

<a name="preview"></a>

## 🔎 Preview, export, and history

Enlarge results, send them to chat, save them as PNG, or regenerate individual panels. Comics in chat messages also have an enlargement button, particularly useful on phones.

History does not save every experimental generation. An entry is created only when you explicitly:

- send the comic to chat; or
- save the page as PNG.

History holds up to 24 entries across all contexts and displays only the current context's work. Open an image, send it to chat, delete an entry, or clear the list from history.

After sending, the disabled **Добавлено в чат** button confirms the image was added to the message. SillyTavern does not separately confirm the write to disk. If the Forge detects a save error, click **Повторить сохранение** in the same preview. Retrying saves the chat without adding a second message or image.

Expand **Prompt изображения** to check the image profile, model, selected reference count and chat text usage. This summary describes the planned request. An unavailable file can reduce the number of images sent.

Panels share each successfully loaded reference during one generation. If a read fails, a later panel can try again. A new run or retry reads the files again. The number of model requests and the attachment order stay the same.

After an error, click **Скопировать диагностику** below the progress indicator to copy the Comic Forge version, stage, API type, HTTP status and panel count for the first failure in this run. A dash means the value is unavailable. The summary excludes chat text, prompts, server responses, keys and URLs. The button sends nothing over the network.

Before posting, click **Повторить неудачные** to retry only the remaining failed panels using the original plan. Completed panels stay in place. After changing the draft, connection or references, retry individual panels with the current settings. Post the result manually after a retry.

Click **Отменить генерацию** (Cancel generation) to stop the current run in the Forge. When generating panels separately, completed panels stay in the preview. You can send them without retrying. Automatic posting and PNG export require a complete page. Switching chats cancels generation. Connection changes apply to the next run.

**Tab** and **Shift+Tab** move focus within the open dialog. **Escape** closes the topmost dialog. Closing or minimizing the forge returns focus to the launcher.

<a name="restore"></a>

### Connecting an older profile

Open the intended chat and expand **Восстановить данные из старой версии** in Comic Forge settings. This section appears only when older records are available. Choose an entry and click **Проверить перед восстановлением**. Older versions could shorten different chat names to the same identifier, so confirm only if you recognize the entry.

Linking copies only missing sections and leaves the originals intact. Link before creating a new draft if possible. Older history entries can be viewed or sent again. Clearing the current chat's history leaves them intact. The shared 24-entry limit still applies.

For versions predating profiles, Comic Forge keeps a backup of the old draft and character description under **Без привязки**. Linking the backup to a chat requires manual confirmation.

<a name="automation"></a>

## ⚡ Automation

**Automatically after a bot reply** runs the full sequence only after a normal character reply preceded by a user message. First messages, system entries, and the extension's own comics do not retrigger automation.

Automatic generation prepares the page separately and replaces the manual draft only when the entire page succeeds. Errors and cancellation preserve your work. For a partial result, check the preview and retry the failed panels. If you edit your draft while images are being generated, the finished page stays in the preview for manual posting.

<a name="faq"></a>

## ❓ FAQ

**Do I need a separate draft connection?** You can use the current SillyTavern model. With a manually written scene and a text prompt, you can go straight to image generation.

**How many requests does a page take?** One image request for a whole page, or three for three separate panels. AI drafting, tag conversion, and retries add requests.

**Why did the server reject my size?** Start with **По умолчанию** (Default) and check the API mode under [Connections](#connections). For compatible OpenAI Images servers, try `auto` or omit the size if the server requires it.

**How does hybrid differ from Danbooru?** Hybrid includes prose and dialogue alongside tags. Danbooru sends only tags in the prompt. See [prompt formats](#formats).

**Why are my tags out of date?** The source changed after conversion. Click **Обновить теги** to rebuild or **Оставить мои** to keep your edits.

**How do I share a comic preset?** In the [library](#library), open **⋯ → Экспортировать** on your preset card. The recipient can load the file with **Импорт**.

**What if the image failed to save in chat?** Click **Повторить сохранение** in the same preview. You can retry without generating another image.

**Where is my old draft?** Open the original chat and [review older profiles](#restore) before restoring one.

## 🔒 Storage and privacy

- Settings, profiles, presets, and API keys are stored in SillyTavern extension settings. Do not share settings exports or browser profiles containing your keys.
- Portable `*.bbcf-preset.json` files do not contain API keys, endpoints, or connection profiles.
- Image-request diagnostics do not log keys or full prompts.
- Deleting files from `user/images/bbcf_refs` breaks their associated previews. Recovery requires the original file or a backup.

## ⚠️ Limits

- Up to 6 panels per page.
- Up to 6 concurrent generations.
- `{{recent_chat}}` includes up to 20 messages, up to 1,200 characters of text per message and 5,000 characters total including names and separators. Older messages are dropped first, preserving the order of the remaining messages.
- Visual context can include up to 3 previous chat images. OpenAI Images skips these automatic attachments, including on panel retries. Explicitly selected references are handled separately.
- Up to 24 saved comics and illustrations across all contexts.
- Regular and wardrobe reference limits depend on the provider and model.
- PNG export depends on the browser and image availability in the preview.
- Clipboard paste depends on browser support and page permissions.
- Most image APIs do not report a real completion percentage; the progress indicator shows the current stage and elapsed time.

## 🛠️ Technical details

<details>
<summary>🧭 Workflow</summary>

```mermaid
flowchart LR
    subgraph INPUT["1 · Context"]
        CHAT["Chat"]
        CARD["Character card and persona"]
        REFS["References and wardrobe"]
    end
    subgraph FORGE["2 · Workshop"]
        DRAFT["AI draft"]
        EDITOR["Comic · Illustration"]
        PRESETS["Styles · layouts · presets"]
        PROMPT["Image prompt assembly"]
    end
    subgraph GENERATION["3 · Generation"]
        PROVIDER["API connection"]
        ART["Single illustration"]
        PANELS["Individual panels"]
        PAGE["Whole page in one request"]
    end
    subgraph RESULT["4 · Result"]
        PREVIEW["Preview and regeneration"]
        CHAT_OUT["Send to chat"]
        PNG["Save PNG"]
        HISTORY["History"]
    end
    CHAT --> DRAFT
    CARD --> DRAFT
    DRAFT --> EDITOR
    PRESETS --> EDITOR
    EDITOR --> PROMPT
    REFS --> PROMPT
    PROMPT --> PROVIDER
    PROVIDER --> ART
    ART --> PREVIEW
    PROVIDER --> PANELS
    PROVIDER --> PAGE
    PANELS --> PREVIEW
    PAGE --> PREVIEW
    PREVIEW --> CHAT_OUT
    PREVIEW --> PNG
    CHAT_OUT --> HISTORY
    PNG --> HISTORY
```

Drafting and image generation are separate steps. You can stop after drafting, edit any field, and then send the assembled prompt to your chosen provider.

</details>

### 🧠 Image prompt assembly

**Image prompt** shows the base page text. At submission, the provider adds role instructions for loaded references and its format-specific parameters. Images are attached separately and do not appear in this block as base64; console diagnostics show the submitted reference composition.

In per-panel mode, copy one panel's prompt or all prompts. Whole-page mode provides a single page prompt.

**Chat message context** is used only by AI drafting by default. Enable **Add message context to the image prompt** to include it directly in image generation.

Dialogue and SFX retain the language supplied by the draft. Chibi inserts are not limited to comedy; their descriptions define expressions, treatment and placement. Wrapper instructions do not impose borders, identical lighting or an unchanged mood across panels. Selected style, layout, negative prompt and reference settings still contribute to the request.

In single-page requests, each panel block contains its own dialogue, inserts and SFX. Consecutive lines from one speaker are grouped without changing their order or text. The default draft prompt coordinates speaker and balloon placement; saved user prompts are not automatically rewritten.

In economical mode, shared page information, character lock, references, wardrobe, and context are included once instead of being repeated for every panel.

### Console API

```js
BBComicForge.open()
BBComicForge.settings()
BBComicForge.generateFromDraft(draft)
```

## 👤 Author and credits

- **BB Comic Forge:** BruniikBron / BB extensions.
- 🌐 [BruniikBron: Lo-Fi & Mods](https://bblofi.online/)
- 💬 [Telegram](https://t.me/Brun11kBr0n)
- Image-generation and reference workflows were inspired by [sillyimages](https://github.com/0xl0cal/sillyimages) by 0xl0cal.
- The wardrobe, NPC slots, and some UX ideas were inspired by [SLAYimages](https://github.com/wewwaistyping/SLAYimages) by Wewwa; the ecosystem also credits contributions from hydall, aceeenvw, and other authors.

Comic Forge is not a fork of sillyimages or SLAYimages and does not require either extension.
