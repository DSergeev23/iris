"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Accessibility,
  ArrowLeft,
  Bed,
  Bone,
  Brain,
  Building2,
  CalendarDays,
  CircleAlert,
  ClipboardList,
  Clock3,
  FileText,
  HeartPulse,
  Hospital,
  Info,
  MapPin,
  Phone,
  Play,
  Sparkles,
  Stethoscope,
  Video,
} from "lucide-react";
import type { PortalDepartment } from "../types";
import styles from "./portal-client.module.css";

type Props = { departments: PortalDepartment[]; initialSlug?: string; addressStatus?: "not-found" | "unpublished"; loadError?: boolean };
type Scenario = NonNullable<PortalDepartment["scenario"]>;
type ScenarioStep = Scenario["steps"][number];
type ScenarioAction = ScenarioStep["actions"][number];
type View =
  | { type: "steps" }
  | { type: "step"; stepId: string }
  | { type: "information"; action: ScenarioAction }
  | { type: "media" }
  | { type: "media-detail"; mediaId: string }
  | { type: "emergency" };

function patientText(value: string, name: string) {
  return value.replace(/§NAME§/g, name || "пациент").replace(/\*(.+?)\*/g, "$1").trim();
}

function patientButtonText(value: string, name: string) {
  return patientText(value, name).replace(/^[⏹⏩⏪✅❗📌📞👉👇🧾📹⏰📃❓🔄◀️]+\s*/, "");
}

function cx(...names: Array<string | false | null | undefined>) {
  return names.filter(Boolean).join(" ");
}

export function PortalClient({ departments, initialSlug, addressStatus, loadError = false }: Props) {
  const matchedInitialIndex = departments.findIndex((item) => item.slug === initialSlug);
  const [departmentIndex, setDepartmentIndex] = useState(Math.max(0, matchedInitialIndex));
  const [isUnavailableAddress, setIsUnavailableAddress] = useState(Boolean(initialSlug && matchedInitialIndex === -1));
  const [history, setHistory] = useState<View[]>([]);
  const [patientName, setPatientName] = useState("");
  const [hasPersonalDataConsent, setHasPersonalDataConsent] = useState(false);
  const [isScenarioStarted, setIsScenarioStarted] = useState(false);
  const [mediaExpanded, setMediaExpanded] = useState(false);
  const department = departments[departmentIndex] ?? departments[0];
  const view = history.at(-1) ?? null;

  useEffect(() => {
    document.body.style.overflow = view ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [view]);

  const media = department?.media ?? [];
  const hasVideo = media.some((item) => item.kind === "VIDEO");
  const hasHead = Boolean(department?.head?.name.trim());
  const initials = useMemo(() => {
    if (!department?.head?.name) return "И";
    return department.head.name.split(" ").filter(Boolean).map((part) => part[0]).slice(0, 2).join("");
  }, [department]);

  if (loadError) {
    return <main className={styles.empty}>
      <Stethoscope size={48} />
      <h1>Раздел временно недоступен</h1>
      <p>Не удалось загрузить материалы. Попробуйте открыть страницу позже.</p>
      <a className={styles.chip} href={initialSlug ? `/portal?department=${encodeURIComponent(initialSlug)}` : "/portal"}>Повторить загрузку</a>
    </main>;
  }

  if (isUnavailableAddress) {
    return <main className={styles.empty}>
      <Stethoscope size={48} />
      <h1>{addressStatus === "unpublished" ? "Раздел временно недоступен" : "Раздел не найден"}</h1>
      <p>{addressStatus === "unpublished" ? "Отделение сейчас не опубликовано. Выберите доступное отделение." : "Проверьте адрес или выберите доступное отделение."}</p>
      <a className={styles.chip} href="/portal">В начало портала</a>
      <div className={styles.emptyActions}>{departments.map((item, index) => <button className={styles.chip} key={item.id} type="button" onClick={() => selectDepartment(index)}><DepartmentIcon department={item} />{item.name}</button>)}</div>
    </main>;
  }

  if (!department) {
    return <main className={styles.empty}>
      <Stethoscope size={48} />
      <h1>Отделения пока не опубликованы</h1>
      <p>Раздел временно недоступен. Попробуйте зайти позже.</p>
    </main>;
  }

  function selectDepartment(index: number) {
    setDepartmentIndex(index);
    setIsUnavailableAddress(false);
    setHistory([]);
    setPatientName("");
    setHasPersonalDataConsent(false);
    setIsScenarioStarted(false);
    setMediaExpanded(false);
    const selected = departments[index];
    if (selected) {
      const url = new URL(window.location.href);
      url.searchParams.set("department", selected.slug);
      window.history.replaceState({}, "", url);
    }
  }

  function open(next: View) {
    setHistory((current) => [...current, next]);
  }

  function close() {
    setHistory([]);
    setPatientName("");
    setHasPersonalDataConsent(false);
    setIsScenarioStarted(false);
  }

  function goBack() {
    setHistory((current) => current.slice(0, -1));
  }

  function handleAction(action: ScenarioAction) {
    if (action.kind === "RESTART") {
      close();
      return open({ type: "steps" });
    }
    if (action.kind === "STEP" && action.targetStepId) return open({ type: "step", stepId: action.targetStepId });
    if (action.kind === "MEDIA" && action.targetMediaId) return open({ type: "media-detail", mediaId: action.targetMediaId });
    if (action.kind === "MEDIA") return open({ type: "media" });
    if (action.kind === "EMERGENCY") return open({ type: "emergency" });
    open({ type: "information", action });
  }

  function openMediaItem(item: PortalDepartment["media"][number]) {
    const videoStep = department.scenario?.steps.find((step) => step.videoMediaId === item.id);
    open(videoStep ? { type: "step", stepId: videoStep.id } : { type: "media-detail", mediaId: item.id });
  }

  return <main className={styles.portal}>
    <div className={styles.app}>
      <div className={styles.shell}>
        <header className={styles.topbar}>
          <div className={styles.intro}>
            <div className={styles.brandline}><Sparkles />ГКБ №1 им. Н.И. Пирогова<Sparkles /></div>
            <h1>{department.scenario?.welcomeText ? "ИРИС - Ваша справочная служба в больнице" : "ИРИС помогает пациенту не потеряться в больнице"}</h1>
            {department.scenario?.welcomeText ? <p>Здесь собраны сценарии, памятки и короткие видео, чтобы быстро сориентироваться в лечении и восстановлении.</p> : department.intro && <p>{department.intro}</p>}
            <nav className={styles.clinicalChips} aria-label="Выбор отделения">
              {departments.map((item, index) => <button
                key={item.id}
                type="button"
                className={cx(styles.chip, index === departmentIndex && styles.activeChip)}
                aria-pressed={index === departmentIndex}
                onClick={() => selectDepartment(index)}
              ><DepartmentIcon department={item} />{item.name}</button>)}
            </nav>
          </div>
          <div className={styles.topActions}>
            {department.scenario && <button className={cx(styles.pill, styles.primaryPill)} onClick={() => open({ type: "steps" })}>Помочь мне сориентироваться</button>}
            <a className={cx(styles.pill, styles.secondaryPill)} href="#department-info"><Hospital />Об отделении</a>
          </div>
        </header>

        <section className={styles.grid}>
          <article className={cx(styles.card, styles.primaryCard, styles.glass, styles.noise)}>
            <div>
              <div className={styles.cardTitle}><Sparkles />Помощник пациента<Sparkles /></div>
              <div className={styles.irisMark}>И</div>
              <p className={styles.bigText}>Что Вам нужно сейчас?</p>
              <p className={styles.mutedLight}>{department.scenario?.welcomeText ? "Выберите один из двух понятных путей." : department.scenario ? "Выберите подходящий путь." : "Сценарий пока недоступен."} Если плохо или боль усиливается, зовите медсестру.</p>
            </div>
            <div className={styles.actions}>
              {department.scenario && <ActionButton icon={<ClipboardList />} title="Помочь мне сориентироваться" body={department.scenario.description || "Подскажу, что делать на Вашем этапе"} onClick={() => open({ type: "steps" })} />}
              {media.length ? <ActionButton icon={<Video />} title="Видео и памятки" body="Открыть сразу, без вопросов" onClick={() => open({ type: "media" })} /> : <p className={styles.emptyMedia}>Материалы пока не опубликованы.</p>}
            </div>
          </article>

          <div className={styles.stack}>
            <article className={cx(styles.card, styles.noticeCard, styles.glass, styles.noise)}>
              <div className={styles.leftCardTitle}>{department.scenario ? "Больничный сценарий" : "Информация отделения"}</div>
              <p>{department.scenario?.welcomeText ? "ИРИС не пытается быть врачом. Он показывает памятки отделения, видео восстановления и помогает быстро найти следующий шаг." : department.scenario ? "ИРИС не пытается быть врачом. Он показывает памятки отделения, видео и помогает быстро найти следующий шаг." : "Сценарий пока недоступен. Вы можете посмотреть справку об отделении и при необходимости позвать персонал."}</p>
            </article>
            <article className={cx(styles.card, styles.emergencyCard, styles.glass, styles.noise)}>
              <div className={styles.leftCardTitle}><CircleAlert aria-hidden="true" />Если стало плохо</div>
              <p className={styles.emergencyTitle}>{department.scenario?.emergencyTitle || "Сразу позовите медсестру"}</p>
              <p className={styles.mutedLight}>{department.scenario?.emergencyBody || "Боль, одышка, головокружение, кровотечение, онемение или падение."}</p>
              <button className={styles.emergencyButton} onClick={() => open({ type: "emergency" })}>Что считать срочным</button>
            </article>
          </div>

          <article className={cx(styles.card, styles.mediaCard, styles.glass, styles.noise)}>
            <div>
              <div className={styles.cardTitle}><Sparkles />Медиатека<Sparkles /></div>
              <p className={styles.bigText}>{hasVideo ? "Короткие видео восстановления" : media.length ? "Памятки отделения" : "Видео и памятки"}</p>
              {hasVideo && <div className={styles.marquee} aria-hidden="true"><div className={styles.marqueeTrack}>
                {[Bed, Accessibility, Bone, Stethoscope, HeartPulse, Building2, Video, Bed].map((Icon, index) => <span className={styles.tile} key={index}><Icon /></span>)}
              </div></div>}
            </div>
            <div className={styles.mediaList}>
              {(department.scenario?.welcomeText || mediaExpanded ? media : media.slice(0, 5)).map((item) => <MediaRow key={item.id} item={item} onClick={() => openMediaItem(item)} />)}
              {!media.length && <p className={styles.emptyMedia}>Материалы пока не опубликованы</p>}
              {media.length > 5 && !department.scenario?.welcomeText && <button type="button" className={styles.mediaExpand} aria-expanded={mediaExpanded} onClick={() => setMediaExpanded((current) => !current)}>{mediaExpanded ? "Свернуть материалы" : "Показать все материалы"}</button>}
            </div>
          </article>
        </section>

        <section className={cx(styles.departmentInfo, !hasHead && styles.departmentInfoSingle)} id="department-info">
          {hasHead && <article className={cx(styles.card, styles.doctorCard, styles.glass, styles.noise)}>
            <div className={styles.doctorLayout}>
              <HeadPhoto key={department.id} photoUrl={department.head?.photoUrl} name={department.head?.name || ""} initials={initials} />
              <div>
                <div className={styles.doctorRole}>{department.head?.role || "Заведующий отделением"}</div>
                <h2>{department.head?.name || "Команда отделения"}</h2>
                <p>{department.head?.biography || "Информация о заведующем появится после заполнения в админке."}</p>
              </div>
            </div>
          </article>}
          <article className={cx(styles.card, styles.referenceCard, styles.glass, styles.noise)}>
            <div className={styles.doctorRole}>Справка по отделению</div>
            <h2>{department.reference?.title || department.name}</h2>
            <p>{department.reference?.description || department.intro}</p>
            <div className={styles.referenceList}>{department.facts.map((fact) => <div className={styles.referenceItem} key={fact.id}>
              <span className={styles.referenceIcon}><FactIcon iconKey={fact.iconKey} /></span>
              <span className={styles.referenceCopy}><strong>{fact.title}</strong><span>{fact.body}</span></span>
            </div>)}</div>
          </article>
        </section>
      </div>
    </div>

    {view && <section className={styles.panel} role="dialog" aria-modal="true" aria-label="Экран ИРИС">
      <div className={styles.panelInner}>
        <nav className={styles.panelNav}>
          <button className={styles.navButton} onClick={goBack}><ArrowLeft />Назад</button>
          <button className={styles.navButton} onClick={close}>В начало</button>
          <span className={styles.navTitle}>ИРИС · {department.name}</span>
        </nav>
        <div className={cx(styles.screen, styles.glass, styles.noise)}><PanelContent department={department} view={view} open={open} onAction={handleAction} patientName={patientName} setPatientName={setPatientName} hasPersonalDataConsent={hasPersonalDataConsent} setHasPersonalDataConsent={setHasPersonalDataConsent} isScenarioStarted={isScenarioStarted} onStart={(name) => { setPatientName(name); setIsScenarioStarted(true); }} /></div>
      </div>
    </section>}
  </main>;
}

function PanelContent({ department, view, open, onAction, patientName, setPatientName, hasPersonalDataConsent, setHasPersonalDataConsent, isScenarioStarted, onStart }: { department: PortalDepartment; view: View; open: (view: View) => void; onAction: (action: ScenarioAction) => void; patientName: string; setPatientName: (name: string) => void; hasPersonalDataConsent: boolean; setHasPersonalDataConsent: (hasConsent: boolean) => void; isScenarioStarted: boolean; onStart: (name: string) => void }) {
  const scenario = department.scenario;
  const firstStep = scenario?.steps.find((step) => !step.isAuxiliary);

  if (view.type === "steps") {
    if (!isScenarioStarted) return <ScenarioStart welcomeText={scenario?.welcomeText} patientName={patientName} setPatientName={setPatientName} hasPersonalDataConsent={hasPersonalDataConsent} setHasPersonalDataConsent={setHasPersonalDataConsent} onStart={onStart} />;
    return <><h2>{scenario?.welcomeText ? firstStep?.title || "ИРИС" : patientName ? `${patientName}, ${firstStep?.title || "что сейчас важно?"}` : firstStep?.title || `${department.name}: что сейчас важно?`}</h2><p style={{ whiteSpace: "pre-line" }}>{patientText(firstStep?.description || "Сценарий пока не опубликован.", patientName)}</p><div className={styles.stepGrid}>{firstStep?.actions.map((action) => <PanelAction key={action.id} action={action} steps={scenario?.steps} isMvp={Boolean(scenario?.welcomeText)} patientName={patientName} onClick={() => onAction(action)} />)}</div></>;
  }

  if (view.type === "step") {
    const step = scenario?.steps.find((item) => item.id === view.stepId);
    const menuStep = scenario?.steps.find((item) => item.sourceKey === "stage_selection") || firstStep;
    return <><h2>{patientText(step?.title || "Шаг не найден", patientName)}</h2><p style={{ whiteSpace: "pre-line" }}>{patientText(step?.description || "", patientName)}</p>{step?.isFeedback && <label className={styles.feedbackForm}>Ваш отзыв<textarea maxLength={2000} placeholder="Напишите отзыв" /></label>}{step?.videoUrl && <video className={styles.videoPlayer} controls preload="metadata" src={step.videoUrl}>Ваш браузер не поддерживает видео.</video>}<div className={styles.stepGrid}>{step?.actions.map((action) => <PanelAction key={action.id} action={action} steps={scenario?.steps} isMvp={Boolean(scenario?.welcomeText)} patientName={patientName} onClick={() => onAction(action)} />)}{step && !step.actions.length && menuStep && <button className={styles.panelAction} onClick={() => open({ type: "step", stepId: menuStep.id })}><span className={styles.panelActionIcon}><Hospital /></span><span><strong>В главное меню</strong><span>Вернуться к выбору этапа</span></span><span className={styles.arrow}>›</span></button>}</div>{step?.videoUrl && <div className={styles.warn}><div><CircleAlert /><span><strong>Важно:</strong> если состояние ухудшилось, остановитесь и позовите медсестру.</span></div></div>}</>;
  }

  if (view.type === "information") {
    return <><h2>{view.action.title}</h2><p>{view.action.body}</p><div className={styles.patientChecklist}><div><b><Info /></b><span>{view.action.actionLabel}</span></div></div></>;
  }

  if (view.type === "media") {
    return <><h2>Видео и памятки</h2><p>{scenario?.welcomeText ? "Все обучающие видео из архива. Выберите ролик, чтобы открыть его с текстовой памяткой." : `Материалы для отделения: ${department.name}. Выберите ролик или памятку.`}</p><div className={styles.panelMediaList}>{department.media.map((item) => { const videoStep = scenario?.steps.find((step) => step.videoMediaId === item.id); return <MediaRow key={item.id} item={item} light onClick={() => open(videoStep ? { type: "step", stepId: videoStep.id } : { type: "media-detail", mediaId: item.id })} />; })}{!department.media.length && <p>Материалы пока не опубликованы.</p>}</div></>;
  }

  if (view.type === "media-detail") {
    const item = department.media.find((media) => media.id === view.mediaId);
    return <MediaDetail key={item?.id} item={item} />;
  }

  if (scenario?.welcomeText) return <><h2>Когда срочно звать помощь</h2><p>Если состояние ухудшилось, не продолжайте сценарий и обратитесь к медицинскому персоналу.</p><div className={styles.warn}><div><div>Резкая или усиливающаяся боль.</div><div>Кровотечение, одышка, головокружение или падение.</div><div>Онемение, слабость, невозможность наступить на ногу.</div><div>Температура или резкое ухудшение самочувствия.</div></div></div></>;
  return <><h2>{scenario?.emergencyTitle || "Когда срочно звать помощь"}</h2><div className={styles.warn}><div><CircleAlert /><span>{scenario?.emergencyBody || "Позовите медицинскую сестру кнопкой вызова у кровати или обратитесь на пост."}</span></div></div></>;
}

function MediaDetail({ item }: { item?: PortalDepartment["media"][number] }) {
  const [retry, setRetry] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const url = item?.url ? `${item.url}?retry=${retry}` : undefined;

  return <>
    <h2>{item?.title || "Материал не найден"}</h2>
    <p>{item?.description}</p>
    {url && item?.kind === "VIDEO" && <video key={url} className={styles.videoPlayer} controls preload="metadata" src={url} onError={() => setLoadFailed(true)}>Ваш браузер не поддерживает видео.</video>}
    {url && item?.kind === "DOCUMENT" && <a className={styles.documentLink} href={url} target="_blank" rel="noreferrer"><FileText />Открыть PDF</a>}
    {url && item?.kind === "IMAGE" && !loadFailed && <img key={url} className={styles.materialImage} src={url} alt={item.title} onError={() => setLoadFailed(true)} />}
    {(!url || !item || !["VIDEO", "DOCUMENT", "IMAGE"].includes(item.kind)) && <p>Материал недоступен.</p>}
    {loadFailed && <div className={styles.mediaReload}>
      <p>Не удалось загрузить {item?.kind === "IMAGE" ? "изображение" : "видео"}. Проверьте соединение и попробуйте ещё раз.</p>
      <button className={styles.startButton} type="button" onClick={() => { setLoadFailed(false); setRetry((value) => value + 1); }}>Загрузить ещё раз</button>
    </div>}
    <div className={styles.warn}><div><CircleAlert /><span><strong>Важно:</strong> если состояние ухудшилось, остановитесь и позовите медсестру.</span></div></div>
  </>;
}

function HeadPhoto({ photoUrl, name, initials }: { photoUrl?: string | null; name: string; initials: string }) {
  const [failed, setFailed] = useState(false);
  return <div className={styles.doctorPhoto}>{photoUrl && !failed ? <img src={photoUrl} alt={`Заведующий отделением ${name}`} onError={() => setFailed(true)} /> : initials}</div>;
}

function ScenarioStart({ welcomeText, patientName, setPatientName, hasPersonalDataConsent, setHasPersonalDataConsent, onStart }: { welcomeText?: string; patientName: string; setPatientName: (name: string) => void; hasPersonalDataConsent: boolean; setHasPersonalDataConsent: (hasConsent: boolean) => void; onStart: (name: string) => void }) {
  const [hasTriedConsent, setHasTriedConsent] = useState(false);
  const trimmedName = patientName.trim();
  const isValidName = welcomeText ? Boolean(trimmedName) : /^[\p{L}]+(?:[ '-][\p{L}]+)*$/u.test(trimmedName);
  const showNameError = (patientName.length > 0 || hasTriedConsent) && !isValidName;

  return <form className={styles.scenarioStart} onSubmit={(event) => { event.preventDefault(); if (isValidName && hasPersonalDataConsent) onStart(trimmedName); }}>
    <div><h2>{welcomeText ? "ИРИС" : "Давайте познакомимся"}</h2><p style={{ whiteSpace: "pre-line" }}>{welcomeText || "Напишите, как к Вам обращаться, чтобы начать."}</p></div>
    <label className={styles.nameField}>{welcomeText ? "Как к Вам обращаться?" : "Ваше имя"}<input value={patientName} onChange={(event) => setPatientName(event.target.value)} autoComplete="name" maxLength={welcomeText ? 80 : 100} placeholder={welcomeText ? "Введите имя" : undefined} aria-invalid={showNameError} aria-describedby={showNameError ? "patient-name-error" : undefined} required /></label>
    {showNameError && <p className={styles.nameError} id="patient-name-error" role="alert">{trimmedName && !welcomeText ? "Введите имя буквами. Можно использовать пробел, дефис или апостроф." : "Введите имя, чтобы продолжить."}</p>}
    <label className={styles.consent}><input type="checkbox" checked={hasPersonalDataConsent} onChange={(event) => { if (event.target.checked && !isValidName) setHasTriedConsent(true); setHasPersonalDataConsent(event.target.checked); }} required /><span>{welcomeText ? "Я даю согласие на обработку персональных данных для персонализации сценария." : "Согласен на обработку персональных данных"}</span></label>
    <button className={styles.startButton} type="submit" disabled={!isValidName || !hasPersonalDataConsent}>{welcomeText ? "Продолжить" : "Далее"}</button>
  </form>;
}

function ActionButton({ icon, title, body, onClick }: { icon: ReactNode; title: string; body: string; onClick: () => void }) {
  return <button className={styles.action} onClick={onClick}><span className={styles.actionIcon}>{icon}</span><span><strong>{title}</strong><span>{body}</span></span><span className={styles.arrow}>›</span></button>;
}

function MvpActionIcon({ action, steps }: { action: ScenarioAction; steps?: ScenarioStep[] }) {
  const text = action.title.toLowerCase();
  const next = (steps?.find((step) => step.id === action.targetStepId)?.sourceKey || "").toLowerCase();
  const key = text.includes("видео") || /video|guidelines|walking|getting/.test(next) ? "media"
    : text.includes("назад") ? "back" : text.includes("главное") ? "hospital"
    : text.includes("реабил") ? "rehab" : text.includes("анк") ? "question"
    : text.includes("спасибо") || text.includes("сделано") ? "check"
    : text.includes("операц") ? "prepare" : text.includes("выпис") ? "discharge"
    : text.includes("срочно") || text.includes("плохо") ? "alert" : "question";
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {key === "media" && <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m10 9 5 3-5 3V9zM6 19v2M18 19v2" /></>}
    {key === "back" && <path d="M15 18 9 12l6-6" />}
    {key === "hospital" && <><path d="M4 21h16M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M10 8h4M12 6v4M9 14h1M14 14h1M10 21v-4h4v4" /></>}
    {key === "rehab" && <path d="M8 21 16 3M12 12h6M15 21V3M12 6h7" />}
    {key === "question" && <><circle cx="12" cy="12" r="9" /><path d="M9.5 9a2.7 2.7 0 1 1 4.9 1.6c-.8 1-2.4 1.4-2.4 3.2M12 17.5h.01" /></>}
    {key === "check" && <path d="M20 7 9 18l-5-5" />}
    {key === "prepare" && <path d="M4 20 20 4m-6 0 6 6M11 7 7 3M4 6l4 4M6 18h8M10 14v8" />}
    {key === "discharge" && <path d="M5 21V5h9M14 3h6v6m0-6-9 9M9 17h6M9 13h2" />}
    {key === "alert" && <><path d="M12 3 2.8 19a2 2 0 0 0 1.7 3h15a2 2 0 0 0 1.7-3zM12 9v5M12 18h.01" /></>}
  </svg>;
}

function PanelAction({ action, steps, isMvp, patientName, onClick }: { action: ScenarioAction; steps?: ScenarioStep[]; isMvp: boolean; patientName: string; onClick: () => void }) {
  return <button className={styles.panelAction} onClick={onClick}><span className={styles.panelActionIcon}>{isMvp ? <MvpActionIcon action={action} steps={steps} /> : action.kind === "MEDIA" ? <Video /> : action.kind === "EMERGENCY" ? <CircleAlert /> : <ClipboardList />}</span><span><strong>{patientButtonText(action.title, patientName)}</strong>{action.body && <span>{patientText(action.body, patientName)}</span>}</span><span className={styles.arrow}>›</span></button>;
}

function MediaRow({ item, onClick, light = false }: { item: PortalDepartment["media"][number]; onClick: () => void; light?: boolean }) {
  return <button className={cx(styles.mediaRow, light && styles.lightMediaRow)} onClick={onClick}><span className={styles.mediaIcon}>{item.kind === "VIDEO" ? <Play /> : <FileText />}</span><span><strong>{item.title}</strong><small>{item.kind === "VIDEO" ? "Видео" : item.kind === "DOCUMENT" ? "PDF" : "Изображение"}</small></span></button>;
}

function DepartmentIcon({ department }: { department: PortalDepartment }) {
  const value = `${department.slug} ${department.name}`.toLowerCase();
  if (value.includes("neuro") || value.includes("невр")) return <Brain />;
  if (value.includes("trauma") || value.includes("травм")) return <Bone />;
  return <Stethoscope />;
}

function FactIcon({ iconKey }: { iconKey: string }) {
  if (iconKey === "clock") return <Clock3 />;
  if (iconKey === "map-pin") return <MapPin />;
  if (iconKey === "phone") return <Phone />;
  if (iconKey === "calendar") return <CalendarDays />;
  if (iconKey === "heart-pulse") return <HeartPulse />;
  return <Info />;
}
