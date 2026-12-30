import { type Locale, LOCALE_NAMES, LOCALES } from '@zeroluck/localization';
import { type GameRecord, ImportError } from '@zeroluck/storage';
import { useRef, useState } from 'react';
import { useI18n } from '../app/i18n';
import { href } from '../app/router';
import { engineReady, rooms, store } from '../app/services';
import { canTellBattery } from '../app/battery';
import { BOARDS, boardOf, THEMES, updateSettings, useSettings } from '../app/settings';
import { cardOf, loadGame } from '../games';
import { rebuild } from '../play/timeline';
import { AppSection } from '../ui/AppSection';
import { Choices, Confirm, type Question, Switch } from '../ui/controls';
import { LookPicker } from '../ui/LookPicker';
import { Page } from '../ui/Page';

function download(text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `zeroluck-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

/** Whether the engine agrees with every move and the result. */
const verify = async (record: GameRecord) =>
  cardOf(record.game) !== undefined && rebuild(await loadGame(record.game), record) !== null;

export function SettingsScreen() {
  const { t, locale } = useI18n();
  const settings = useSettings();
  const file = useRef<HTMLInputElement>(null);
  const [report, setReport] = useState('');
  const [question, setQuestion] = useState<Question | null>(null);

  const importFile = async (chosen: File) => {
    try {
      await engineReady();
      const result = await store.import(await chosen.text(), verify);
      setReport(t('settings.imported', { ...result }));
    } catch (error) {
      if (!(error instanceof ImportError)) console.error(error);
      setReport(t('settings.importFailed'));
    }
  };

  return (
    <Page back={href.home} className="settings">
      <h1>{t('settings.title')}</h1>
      <Choices<Locale>
        legend={t('settings.language')}
        value={locale}
        onChange={(value) => updateSettings({ locale: value })}
        choices={LOCALES.map((value) => ({ value, label: <span lang={value}>{LOCALE_NAMES[value]}</span> }))}
      />
      <Choices
        legend={t('settings.theme')}
        value={settings.theme}
        onChange={(theme) => updateSettings({ theme })}
        choices={THEMES.map((value) => ({ value, label: t(`settings.theme.${value}`) }))}
      />
      <Choices
        legend={t('settings.board')}
        value={boardOf(settings)}
        onChange={(board) => updateSettings({ board })}
        choices={BOARDS.map((value) => ({ value, label: t(`settings.board.${value}`) }))}
      />
      <LookPicker />
      <div className="field">
        <Choices
          legend={t('settings.saver')}
          value={settings.saver === null ? (canTellBattery ? 'auto' : 'off') : settings.saver ? 'on' : 'off'}
          onChange={(value) => updateSettings({ saver: value === 'auto' ? null : value === 'on' })}
          choices={(canTellBattery ? (['auto', 'on', 'off'] as const) : (['on', 'off'] as const)).map((value) => ({
            value,
            label: t(`settings.saver.${value}`),
          }))}
        />
        <p className="fine">
          {t('settings.saver.text')} {canTellBattery && t('settings.saver.auto.text')}
        </p>
      </div>
      <section aria-labelledby="settings-game">
        <h2 id="settings-game">{t('settings.game')}</h2>
        <Switch
          label={t('settings.sound')}
          checked={settings.sound}
          onChange={(sound) => updateSettings({ sound })}
        />
        <Switch
          label={t('settings.hints')}
          checked={settings.hints}
          onChange={(hints) => updateSettings({ hints })}
        />
        <Switch label={t('settings.help')} checked={settings.help} onChange={(help) => updateSettings({ help })} />
        <Switch
          label={t('settings.motion')}
          checked={settings.reduceMotion}
          onChange={(reduceMotion) => updateSettings({ reduceMotion })}
        />
      </section>
      <section aria-labelledby="settings-data">
        <h2 id="settings-data">{t('settings.data')}</h2>
        <p>{t('settings.data.text')}</p>
        <div className="row">
          <button type="button" className="button" onClick={() => void store.export().then(download)}>
            {t('settings.export')}
          </button>
          <button type="button" className="button" onClick={() => file.current?.click()}>
            {t('settings.import')}
          </button>
          <button
            type="button"
            className="button danger"
            onClick={() =>
              setQuestion({
                title: t('settings.clear.ask'),
                text: t('settings.clear.text'),
                action: t('settings.clear'),
                run: () => {
                  rooms.clear();
                  void store.clear().then(() => setReport(t('settings.cleared')));
                },
              })
            }
          >
            {t('settings.clear')}
          </button>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const [chosen] = e.target.files ?? [];
              e.target.value = '';
              if (chosen) void importFile(chosen);
            }}
          />
        </div>
        <p role="status">{report}</p>
      </section>
      <AppSection />
      <Confirm question={question} onClose={() => setQuestion(null)} />
    </Page>
  );
}
