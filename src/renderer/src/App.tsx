import { useEffect, useMemo, useRef } from 'react'
import {
  DEFAULT_QQ_CONFIG,
  DEFAULT_STICKER_CAPTION_CONFIG,
  DEFAULT_VOICE_CONFIG,
  DEFAULT_WALLPAPER_SETTINGS
} from '@shared/types'
import type {
  ModelProfileView,
  StickerCaptionConfigView,
  VoiceConfigView
} from '@shared/types'
import AmbientBackground from './components/AmbientBackground'
import AuthView from './components/AuthView'
import ChatHeader from './components/ChatHeader'
import Composer from './components/Composer'
import DiaryView from './components/DiaryView'
import EmptyState from './components/EmptyState'
import MemoryDrawer from './components/MemoryDrawer'
import MessageList from './components/MessageList'
import SettingsDialog from './components/SettingsDialog'
import Sidebar from './components/Sidebar'
import TitleBar from './components/TitleBar'
import MemoryGraphView from './components/graph/MemoryGraphView'
import {
  effectiveWallpaperSelection,
  resolveWallpaper
} from './lib/wallpaper'
import {
  syncRootWallpaperVars,
  useWallpaperTheme,
  wallpaperThemeStyle
} from './lib/wallpaperTheme'
import { useChatStore } from './stores/chatStore'

const FALLBACK_CAPTION_VIEW: StickerCaptionConfigView = {
  enabled: DEFAULT_STICKER_CAPTION_CONFIG.enabled,
  baseUrl: DEFAULT_STICKER_CAPTION_CONFIG.baseUrl,
  model: DEFAULT_STICKER_CAPTION_CONFIG.model,
  apiKeyMasked: '',
  configured: false
}

const FALLBACK_VOICE_VIEW: VoiceConfigView = {
  enabled: DEFAULT_VOICE_CONFIG.enabled,
  baseUrl: DEFAULT_VOICE_CONFIG.baseUrl,
  model: DEFAULT_VOICE_CONFIG.model,
  qqEnabled: DEFAULT_VOICE_CONFIG.qqEnabled,
  maxChars: DEFAULT_VOICE_CONFIG.maxChars,
  apiKeyMasked: '',
  configured: false
}

/**
 * 独立订阅输入框草稿状态，避免每次按键导致侧边栏、消息列表与背景整树重渲染。
 */
function ComposerSection({
  conversationId,
  conversationProfile,
  streaming
}: {
  conversationId: string | undefined
  conversationProfile: ModelProfileView | null
  streaming: boolean
}): JSX.Element {
  const draft = useChatStore((state) => state.draft)
  const draftImages = useChatStore((state) => state.draftImages)
  const imageMode = useChatStore((state) => state.imageMode)
  const activeImageProfile = useChatStore((state) => state.activeImageProfile)
  const stickers = useChatStore((state) => state.stickers)
  const imageBusy = useChatStore(
    (state) => Object.keys(state.imageProgress).length > 0
  )
  const setDraft = useChatStore((state) => state.setDraft)
  const sendMessage = useChatStore((state) => state.sendMessage)
  const stopGenerating = useChatStore((state) => state.stopGenerating)
  const sendSticker = useChatStore((state) => state.sendSticker)
  const pickDraftImages = useChatStore((state) => state.pickDraftImages)
  const removeDraftImage = useChatStore((state) => state.removeDraftImage)
  const setImageMode = useChatStore((state) => state.setImageMode)
  const openSettings = useChatStore((state) => state.openSettings)

  const canSend =
    imageMode === 'image'
      ? Boolean(activeImageProfile)
      : Boolean(conversationProfile)
  const busy = imageMode === 'image' ? imageBusy || streaming : streaming

  return (
    <Composer
      value={draft}
      disabled={!canSend}
      busy={busy}
      streaming={streaming}
      mode={imageMode}
      imageProfileName={activeImageProfile?.name ?? null}
      stickers={stickers}
      conversationId={conversationId}
      images={draftImages}
      imagesEnabled={Boolean(conversationProfile?.vision)}
      onChange={setDraft}
      onSend={() => void sendMessage(draft)}
      onStop={() => void stopGenerating()}
      onSendSticker={(sticker) => void sendSticker(sticker)}
      onPickImages={() => void pickDraftImages()}
      onRemoveImage={removeDraftImage}
      onModeChange={setImageMode}
      onOpenSettings={openSettings}
    />
  )
}

export default function App(): JSX.Element {
  const authInitialized = useChatStore((state) => state.authInitialized)
  const auth = useChatStore((state) => state.auth)
  const authUser = useChatStore((state) => state.authUser)
  const authBusy = useChatStore((state) => state.authBusy)
  const bootstrapAuth = useChatStore((state) => state.bootstrapAuth)
  const current = useChatStore((state) => state.current)
  const config = useChatStore((state) => state.config)
  const activeProfile = useChatStore((state) => state.activeProfile)
  const activeImageProfile = useChatStore((state) => state.activeImageProfile)
  const builtinPersonas = useChatStore((state) => state.builtinPersonas)
  const stickers = useChatStore((state) => state.stickers)
  const captionProgress = useChatStore((state) => state.captionProgress)
  const conversations = useChatStore((state) => state.conversations)
  const sidebarCollapsed = useChatStore((state) => state.sidebarCollapsed)
  const settingsOpen = useChatStore((state) => state.settingsOpen)
  const settingsTab = useChatStore((state) => state.settingsTab)
  const memory = useChatStore((state) => state.memory)
  const memoryOpen = useChatStore((state) => state.memoryOpen)
  const memoryError = useChatStore((state) => state.memoryError)
  const diaryOpen = useChatStore((state) => state.diaryOpen)
  const diaryPersonaId = useChatStore((state) => state.diaryPersonaId)
  const diaries = useChatStore((state) => state.diaries)
  const diaryLoading = useChatStore((state) => state.diaryLoading)
  const diaryError = useChatStore((state) => state.diaryError)
  const graphOpen = useChatStore((state) => state.graphOpen)
  const wallpaperUsage = useChatStore((state) => state.wallpaperUsage)
  const qqStatus = useChatStore((state) => state.qqStatus)

  const streamingMessageId = useChatStore((state) =>
    state.current ? state.streams[state.current.id]?.messageId ?? null : null
  )
  const currentImageGenerating = useChatStore((state) =>
    Boolean(state.current && state.imageProgress[state.current.id])
  )

  useEffect(() => {
    if (!window.api) return
    void bootstrapAuth()
  }, [bootstrapAuth])

  const profiles = config?.profiles ?? []
  const wallpaperSettings =
    config?.wallpaper.settings ?? DEFAULT_WALLPAPER_SETTINGS
  const wallpaperSelection = effectiveWallpaperSelection(current, config)
  const wallpaperAssets = config?.wallpaper.assets ?? []
  const wallpaper = resolveWallpaper(wallpaperSelection, wallpaperAssets)
  const wallpaperPalette = useWallpaperTheme(wallpaperSelection, wallpaperAssets)
  const themeVars = useMemo(
    () => wallpaperThemeStyle(Boolean(wallpaper), wallpaperPalette),
    [wallpaper, wallpaperPalette]
  )
  const wallpaperKey = wallpaperSelection
    ? `${wallpaperSelection.source}:${wallpaperSelection.ref}`
    : ''

  useEffect(() => {
    syncRootWallpaperVars(themeVars)
    return () => syncRootWallpaperVars({})
  }, [themeVars])

  useEffect(() => {
    void window.api?.tintTitleBar(wallpaperSelection)
  }, [wallpaperKey, wallpaperSettings.scrim])

  const memoryButtonRef = useRef<HTMLButtonElement | null>(null)
  const personas = useMemo(
    () => [...builtinPersonas, ...(config?.personas ?? [])],
    [builtinPersonas, config?.personas]
  )
  const memoryPersonaName =
    personas.find((persona) => persona.id === current?.personaId)?.name ?? null

  const streaming = Boolean(streamingMessageId || currentImageGenerating)
  // 对话可能单独指定模型，图片开关与发送能力以当前对话实际使用的有效配置为准
  const conversationProfile =
    (current
      ? profiles.find((profile) => profile.id === current.profileId)
      : null) ?? activeProfile

  const actions = useChatStore.getState()

  if (!window.api) {
    return (
      <div className="flex h-screen items-center justify-center p-8 text-center text-sm text-ink-secondary">
        当前页面没有连接到桌面进程，无法读写配置。请通过 npm run dev 或安装后的 栖语
        桌面应用打开，而不要用浏览器直接访问页面。
      </div>
    )
  }

  if (!authInitialized) {
    return (
      <div className="relative flex h-screen flex-col overflow-hidden text-ink">
        <AmbientBackground wallpaper={null} settings={DEFAULT_WALLPAPER_SETTINGS} />
        <TitleBar />
        <div className="relative z-10 flex flex-1 items-center justify-center text-xs text-ink-tertiary">
          正在唤醒栖语…
        </div>
      </div>
    )
  }

  if (!authUser && auth) {
    return (
      <div className="relative flex h-screen flex-col overflow-hidden text-ink">
        <AmbientBackground wallpaper={null} settings={DEFAULT_WALLPAPER_SETTINGS} />
        <TitleBar />
        <AuthView
          auth={auth}
          busy={authBusy}
          onLogin={actions.loginAccount}
          onRegister={actions.registerAccount}
        />
      </div>
    )
  }

  return (
    <div
      data-wallpaper={wallpaper ? 'active' : undefined}
      className="relative flex h-screen flex-col overflow-hidden text-ink transition-colors duration-300"
      style={themeVars as React.CSSProperties}
    >
      <AmbientBackground wallpaper={wallpaper} settings={wallpaperSettings} />
      <TitleBar />
      <div className="relative z-10 flex min-h-0 flex-1 gap-3 p-3 pt-1">
        <Sidebar
          collapsed={sidebarCollapsed}
          username={authUser?.username ?? null}
          conversations={conversations}
          currentId={current?.id ?? null}
          onCreate={() => void actions.createConversation()}
          onSelect={(id) => void actions.selectConversation(id)}
          onRename={(id, value) => void actions.renameConversation(id, value)}
          onDelete={(id) => void actions.deleteConversation(id)}
          diaryOpen={diaryOpen}
          onOpenDiary={actions.openDiary}
          graphOpen={graphOpen}
          onOpenGraph={actions.openGraph}
          onOpenSettings={actions.openSettings}
          onSwitchAccount={() => void actions.logoutAccount()}
        />

        <div
          className={`relative z-10 flex min-w-0 flex-1 flex-col overflow-hidden rounded-[24px] transition-colors duration-300 ${
            wallpaper
              ? 'stage-ClearWallpaper'
              : graphOpen
                ? 'stage-PorcelainGraph'
                : 'glass glass-veil glass-sheen'
          }`}
        >
          {graphOpen ? (
            <MemoryGraphView
              onClose={actions.closeGraph}
              onOpenConversation={(id) => {
                actions.closeGraph()
                void actions.selectConversation(id)
              }}
            />
          ) : diaryOpen ? (
            <DiaryView
              personas={personas}
              personaId={diaryPersonaId}
              entries={diaries}
              loading={diaryLoading}
              error={diaryError}
              onClose={actions.closeDiary}
              onChangePersona={(id) => void actions.setDiaryPersona(id)}
              onGenerate={actions.generateDiary}
              onSave={actions.updateDiary}
              onDelete={actions.deleteDiary}
            />
          ) : (
            <>
              <ChatHeader
                collapsed={sidebarCollapsed}
                title={current?.title ?? '新对话'}
                profiles={profiles}
                activeProfileId={conversationProfile?.id ?? null}
                personas={personas}
                currentPersonaId={current?.personaId ?? null}
                onToggleSidebar={() => void actions.toggleSidebar()}
                onChangeProfile={(id) => void actions.setProfile(id)}
                onChangePersona={(id) => void actions.setPersona(id)}
                onOpenSettings={actions.openSettings}
                onOpenAppearance={actions.openAppearanceSettings}
                wallpapers={config?.wallpaper.assets ?? []}
                wallpaperSelection={wallpaperSelection}
                hasConversation={Boolean(current)}
                onApplyWallpaper={async (selection) => {
                  if (current) await actions.applyConversationWallpaper(selection)
                  else await actions.setDefaultWallpaper(selection)
                }}
                memoryCount={memory?.items.length ?? 0}
                memoryDisabled={!current}
                onOpenMemory={actions.openMemory}
                memoryButtonRef={memoryButtonRef}
              />

              <main aria-label="消息区" className="min-h-0 flex-1">
                {current && current.messages.length > 0 ? (
                  <MessageList
                    messages={current.messages}
                    streamingMessageId={streamingMessageId}
                    onRegenerate={actions.regenerate}
                    onEditAndResend={actions.editAndResend}
                    onSaveMemory={actions.saveMemoryFromMessage}
                  />
                ) : (
                  <EmptyState
                    hasProfile={Boolean(conversationProfile)}
                    onPick={actions.setDraft}
                    onOpenSettings={actions.openSettings}
                  />
                )}
              </main>

              <ComposerSection
                conversationId={current?.id}
                conversationProfile={conversationProfile}
                streaming={streaming}
              />
            </>
          )}
        </div>
      </div>

      <MemoryDrawer
        open={memoryOpen}
        personaName={memoryPersonaName}
        memory={memory}
        error={memoryError}
        onClose={() => {
          actions.closeMemory()
          memoryButtonRef.current?.focus()
        }}
        onAdd={actions.addMemory}
        onUpdate={actions.updateMemory}
        onDelete={actions.deleteMemory}
        onClear={actions.clearMemory}
        onExport={actions.exportArchive}
        onRebuild={actions.rebuildIndex}
      />

      {settingsOpen && (
        <SettingsDialog
          profiles={profiles}
          activeProfileId={activeProfile?.id ?? null}
          onSave={actions.saveProfile}
          onDelete={actions.deleteProfile}
          onSetDefault={actions.setDefaultProfile}
          onTestConnection={actions.testConnection}
          imageProfiles={config?.imageProfiles ?? []}
          activeImageProfileId={activeImageProfile?.id ?? null}
          onSaveImageProfile={actions.saveImageProfile}
          onDeleteImageProfile={actions.deleteImageProfile}
          onSetDefaultImageProfile={actions.setActiveImageProfile}
          onTestImageConnection={actions.testImageConnection}
          onListComfyCheckpoints={actions.listComfyCheckpoints}
          personas={personas}
          onSavePersona={actions.savePersona}
          onDeletePersona={actions.deletePersona}
          onDuplicatePersona={actions.duplicatePersona}
          onSavePersonaVoice={actions.savePersonaVoice}
          voiceConfig={config?.voice ?? FALLBACK_VOICE_VIEW}
          onSaveVoiceConfig={actions.saveVoiceConfig}
          onTestVoice={actions.testVoice}
          onPreviewVoice={actions.previewVoice}
          stickers={stickers}
          stickerCaption={config?.stickerCaption ?? FALLBACK_CAPTION_VIEW}
          stickerCaptionProgress={captionProgress}
          onImportStickers={actions.importStickers}
          onImportStickersFolder={actions.importStickerFolder}
          onRenameSticker={actions.renameSticker}
          onDeleteSticker={actions.deleteSticker}
          onCaptionSticker={actions.captionSticker}
          onCaptionAllStickers={actions.captionAllStickers}
          onUpdateStickerCaption={actions.updateStickerCaption}
          onSaveStickerCaptionConfig={actions.saveStickerCaptionConfig}
          onTestStickerCaption={actions.testStickerCaptionConnection}
          wallpaperAssets={config?.wallpaper.assets ?? []}
          wallpaperSettings={wallpaperSettings}
          wallpaperDefault={config?.wallpaper.defaultSelection ?? null}
          wallpaperConversation={current?.wallpaper ?? null}
          wallpaperUsage={wallpaperUsage}
          hasConversation={Boolean(current)}
          onImportWallpapers={actions.importWallpapers}
          onRenameWallpaper={actions.renameWallpaper}
          onDeleteWallpaper={actions.deleteWallpaper}
          onApplyConversationWallpaper={actions.applyConversationWallpaper}
          onSetDefaultWallpaper={actions.setDefaultWallpaper}
          onChangeWallpaperSettings={actions.changeWallpaperSettings}
          onResetWallpaperSettings={actions.resetWallpaperSettings}
          qqConfig={config?.qq ?? DEFAULT_QQ_CONFIG}
          qqStatus={qqStatus}
          onSaveQqConfig={actions.saveQqConfig}
          authUser={authUser}
          authState={auth}
          onChangePassword={actions.changePassword}
          onLogout={actions.logoutAccount}
          onDeleteAccount={actions.deleteAccount}
          initialTab={settingsTab}
          onClose={actions.closeSettings}
        />
      )}
    </div>
  )
}
