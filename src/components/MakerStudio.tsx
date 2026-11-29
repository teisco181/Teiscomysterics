import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Database,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileText,
  Fingerprint,
  FlipHorizontal2,
  MapPin,
  Package,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Stamp,
  Trash2,
  Upload,
  UserCog,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import type { BackupBundle } from '../firebaseStore.ts';
import {
  FP_COLS,
  FP_ROWS,
  type AuthUser,
  type CaseEditProposal,
  type CaseFile,
  type CommunityTemplate,
  type EvidenceCategory,
  type EvidenceItem,
  type EvidenceStamp,
  type FingerprintPattern,
  type MapTemplate,
  type Person,
  type PersonStatus,
  type UserAccountSummary,
  type UserRole,
} from '../types.ts';
import {
  cloneMatrix,
  compareFingerprints,
  createEmptyMatrix,
  createSmudgedTrace,
  generateFingerprintPreset,
  generateMatchedFingerprintTrace,
} from '../utils/fingerprint.ts';
import { resolveAssetUrl } from '../utils/assetUrl.ts';
import {
  buildPersonImportAiPrompt,
  parsePersonImportText,
  resolvePersonHomeLocation,
  resolvePersonWorkLocation,
} from '../utils/personImport.ts';
import { FingerprintGrid } from './FingerprintGrid.tsx';
import { PersonAvatar } from './PersonAvatar.tsx';
import { TownMapView } from './TownMapView.tsx';

export type MakerTab =
  | 'dossier'
  | 'kaart'
  | 'personen'
  | 'vingerafdrukken'
  | 'bewijsstukken';

export interface MakerStudioProps {
  currentUser: AuthUser;
  userAccounts: UserAccountSummary[];
  onChangeUserRole: (targetUid: string, nextRole: UserRole) => Promise<void>;
  caseProposals: CaseEditProposal[];
  onSubmitProposal: (summary: string) => Promise<void>;
  onApproveProposal: (proposal: CaseEditProposal, reviewNote?: string) => Promise<void>;
  onRejectProposal: (proposal: CaseEditProposal, reviewNote?: string) => Promise<void>;
  onDeleteProposal: (proposalId: string) => Promise<void>;
  onPreviewProposal: (proposal: CaseEditProposal) => void;
  activeTab: MakerTab;
  onChangeTab: (tab: MakerTab) => void;
  cases: CaseFile[];
  activeCase: CaseFile;
  onSelectCase: (caseId: string) => void;
  onUpdateDraft: (next: CaseFile) => void;
  onSaveCase: (overrideCase?: CaseFile) => Promise<void>;
  onCreateCase: () => Promise<void>;
  onDuplicateCase: (sourceCase: CaseFile) => Promise<void>;
  onDeleteCase: (caseId: string) => Promise<void>;
  onOpenPrintDossier: () => void;
  isDirty: boolean;
  isSaving: boolean;
  saveMessage: string | null;
  mapTemplates: MapTemplate[];
  onSaveNewMapTemplate: (name: string) => Promise<void>;
  onUpdateMapTemplate: (mapId: string) => Promise<void>;
  onApplyMapTemplate: (template: MapTemplate) => void;
  onDeleteMapTemplate: (mapId: string) => Promise<void>;
  communities: CommunityTemplate[];
  onSaveNewCommunity: (name: string, description: string) => Promise<void>;
  onUpdateCommunity: (communityId: string) => Promise<void>;
  onApplyCommunity: (community: CommunityTemplate) => void;
  onCreateCaseFromCommunity: (community: CommunityTemplate) => Promise<void>;
  onDeleteCommunity: (communityId: string) => Promise<void>;
  onExportBackup?: () => BackupBundle;
  onImportBackup?: (
    bundle: BackupBundle
  ) => Promise<{ casesAdded: number; mapsAdded: number; communitiesAdded: number }>;
}

const PRESET_PORTRAITS = [
  {
    label: 'Portret 1 (Havenmeester)',
    url: './src/assets/images/suspect_hendrik_vos_1795419420108.jpg',
  },
  {
    label: 'Portret 2 (Apotheker)',
    url: './src/assets/images/suspect_claire_vermeer_1795419419847.jpg',
  },
  {
    label: 'Portret 3 (Klokkenmaker)',
    url: './src/assets/images/suspect_bram_koster_1795419420117.jpg',
  },
  {
    label: 'Portret 4 (Journaliste)',
    url: './src/assets/images/suspect_lotje_bakker_1795419420110.jpg',
  },
];

export const MakerStudio: React.FC<MakerStudioProps> = ({
  currentUser,
  userAccounts,
  onChangeUserRole,
  caseProposals,
  onSubmitProposal,
  onApproveProposal,
  onRejectProposal,
  onDeleteProposal,
  onPreviewProposal,
  activeTab,
  onChangeTab,
  cases,
  activeCase,
  onSelectCase,
  onUpdateDraft,
  onSaveCase,
  onCreateCase,
  onDuplicateCase,
  onDeleteCase,
  onOpenPrintDossier,
  isDirty,
  isSaving,
  saveMessage,
  mapTemplates,
  onSaveNewMapTemplate,
  onUpdateMapTemplate,
  onApplyMapTemplate,
  onDeleteMapTemplate,
  communities,
  onSaveNewCommunity,
  onUpdateCommunity,
  onApplyCommunity,
  onCreateCaseFromCommunity,
  onDeleteCommunity,
  onExportBackup,
  onImportBackup,
}) => {
  const isAdmin = currentUser.role === 'admin';
  const [copiedCode, setCopiedCode] = useState(false);
  const [selectedPersonId, setSelectedPersonId] = useState<string>(
    activeCase.persons?.[0]?.id ?? ''
  );
  const [selectedEvidenceId, setSelectedEvidenceId] = useState<string>(
    activeCase.evidence?.[0]?.id ?? ''
  );
  const [selectedStampId, setSelectedStampId] = useState<string>(
    activeCase.evidence?.[0]?.stamps?.[0]?.id ?? ''
  );
  const [brushMode, setBrushMode] = useState<'ridge' | 'faint' | 'erase'>('ridge');
  const [fpSeed, setFpSeed] = useState(15);
  const [confirmDeleteCase, setConfirmDeleteCase] = useState(false);

  // Communities state
  const [selectedCommunityId, setSelectedCommunityId] = useState<string>(
    communities[0]?.id ?? ''
  );
  const [newCommunityName, setNewCommunityName] = useState('');
  const [newCommunityDesc, setNewCommunityDesc] = useState('');
  const [communityBusy, setCommunityBusy] = useState(false);
  const [confirmDeleteCommunity, setConfirmDeleteCommunity] = useState(false);
  const [communityMessage, setCommunityMessage] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);

  // Stamp creator controls
  const [stampSourcePersonId, setStampSourcePersonId] = useState<string>(
    activeCase.persons[0]?.id ?? ''
  );
  const [stampSmudge, setStampSmudge] = useState(25);
  const [stampCrop, setStampCrop] = useState<'full' | 'left' | 'right' | 'top' | 'bottom'>(
    'full'
  );

  // Custom matching fingerprint generator modal state
  const [showMatchGeneratorModal, setShowMatchGeneratorModal] = useState(false);
  const [matchTargetMap, setMatchTargetMap] = useState<Record<string, number>>({});
  const [matchSeed, setMatchSeed] = useState(1);
  const [matchStampLabel, setMatchStampLabel] = useState('');

  // Roles & co-maker proposal management state
  const [userSearch, setUserSearch] = useState('');
  const [roleBusyUid, setRoleBusyUid] = useState<string | null>(null);
  const [roleMessage, setRoleMessage] = useState<string | null>(null);
  const [proposalBusyId, setProposalBusyId] = useState<string | null>(null);
  const [proposalNotes, setProposalNotes] = useState<Record<string, string>>({});
  const [showSubmitProposalModal, setShowSubmitProposalModal] = useState(false);
  const [proposalSummaryInput, setProposalSummaryInput] = useState('');
  const [proposalSubmitError, setProposalSubmitError] = useState<string | null>(null);

  const pendingProposals = useMemo(
    () => caseProposals.filter((p) => p.status === 'pending'),
    [caseProposals]
  );

  const myProposals = useMemo(
    () => caseProposals.filter((p) => p.submittedByUid === currentUser.id),
    [caseProposals, currentUser.id]
  );

  const filteredUserAccounts = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return userAccounts;
    return userAccounts.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
    );
  }, [userAccounts, userSearch]);

  // Vingerafdrukken tab search, filter & grouping
  const [fpSearch, setFpSearch] = useState('');
  const [fpGroupMode, setFpGroupMode] = useState<'all' | 'suspects' | 'evidence'>('all');
  const [fpPatternFilter, setFpPatternFilter] = useState<'all' | FingerprintPattern>('all');
  const [selectedFpEvidenceStampId, setSelectedFpEvidenceStampId] = useState<string | null>(null);

  // Person batch import modal state
  const [showImportPersonsModal, setShowImportPersonsModal] = useState(false);
  const [importPersonsText, setImportPersonsText] = useState('');
  const [replaceExistingOnImport, setReplaceExistingOnImport] = useState(false);
  const [personImportMessage, setPersonImportMessage] = useState<string | null>(null);
  const [showImportAiPrompt, setShowImportAiPrompt] = useState(false);
  const [copiedAiPrompt, setCopiedAiPrompt] = useState(false);
  const [focusMapLocationId, setFocusMapLocationId] = useState<string | null>(null);

  const selectedCommunity = useMemo(
    () =>
      communities.find((c) => c.id === selectedCommunityId) ??
      communities[0] ??
      null,
    [communities, selectedCommunityId]
  );

  const selectedPerson = useMemo(
    () =>
      activeCase.persons.find((p) => p.id === selectedPersonId) ??
      activeCase.persons[0] ??
      null,
    [activeCase.persons, selectedPersonId]
  );

  const selectedEvidence = useMemo(
    () =>
      activeCase.evidence.find((e) => e.id === selectedEvidenceId) ??
      activeCase.evidence[0] ??
      null,
    [activeCase.evidence, selectedEvidenceId]
  );

  const selectedStamp = useMemo(
    () =>
      selectedEvidence?.stamps?.find((s) => s.id === selectedStampId) ??
      selectedEvidence?.stamps?.[0] ??
      null,
    [selectedEvidence, selectedStampId]
  );

  const stampsByPersonId = useMemo(() => {
    const map = new Map<
      string,
      Array<{ evidenceId: string; evidenceCode: string; evidenceTitle: string; stamp: EvidenceStamp }>
    >();
    for (const ev of activeCase.evidence ?? []) {
      for (const st of ev.stamps ?? []) {
        if (!st.personId) continue;
        const list = map.get(st.personId) ?? [];
        list.push({
          evidenceId: ev.id,
          evidenceCode: ev.code,
          evidenceTitle: ev.title,
          stamp: st,
        });
        map.set(st.personId, list);
      }
    }
    return map;
  }, [activeCase.evidence]);

  const filteredFpPersons = useMemo(() => {
    const q = fpSearch.trim().toLowerCase();
    return (activeCase.persons ?? []).filter((person) => {
      if (fpGroupMode === 'suspects' && person.status !== 'verdachte') {
        return false;
      }
      if (fpPatternFilter !== 'all' && person.fingerprintPattern !== fpPatternFilter) {
        return false;
      }
      if (!q) return true;
      const linkedStamps = stampsByPersonId.get(person.id) ?? [];
      const matchesPerson =
        (person.name ?? '').toLowerCase().includes(q) ||
        (person.code ?? '').toLowerCase().includes(q) ||
        (person.fingerprintCode ?? '').toLowerCase().includes(q) ||
        (person.fingerprintPattern ?? '').toLowerCase().includes(q) ||
        (person.status ?? '').toLowerCase().includes(q);
      const matchesLinkedEvidence = linkedStamps.some(
        (item) =>
          (item.evidenceCode ?? '').toLowerCase().includes(q) ||
          (item.evidenceTitle ?? '').toLowerCase().includes(q) ||
          (item.stamp.label ?? '').toLowerCase().includes(q)
      );
      return matchesPerson || matchesLinkedEvidence;
    });
  }, [activeCase.persons, fpSearch, fpGroupMode, fpPatternFilter, stampsByPersonId]);

  const filteredFpEvidenceGroups = useMemo(() => {
    const q = fpSearch.trim().toLowerCase();
    return (activeCase.evidence ?? [])
      .map((ev) => {
        const stampsWithPerson = (ev.stamps ?? [])
          .map((st) => ({
            stamp: st,
            person: (activeCase.persons ?? []).find((p) => p.id === st.personId) ?? null,
          }))
          .filter(({ stamp, person }) => {
            if (fpPatternFilter !== 'all' && person?.fingerprintPattern !== fpPatternFilter) {
              return false;
            }
            if (!q) return true;
            return (
              (ev.title ?? '').toLowerCase().includes(q) ||
              (ev.code ?? '').toLowerCase().includes(q) ||
              (stamp.label ?? '').toLowerCase().includes(q) ||
              (person?.name?.toLowerCase().includes(q) ?? false) ||
              (person?.fingerprintCode?.toLowerCase().includes(q) ?? false) ||
              (person?.fingerprintPattern?.toLowerCase().includes(q) ?? false)
            );
          });
        return { evidence: ev, items: stampsWithPerson };
      })
      .filter(({ evidence, items }) => {
        if (items.length > 0) return true;
        if (!q && fpPatternFilter === 'all') return true;
        return (
          fpPatternFilter === 'all' &&
          ((evidence.title ?? '').toLowerCase().includes(q) ||
            (evidence.code ?? '').toLowerCase().includes(q))
        );
      });
  }, [activeCase.evidence, activeCase.persons, fpSearch, fpPatternFilter]);

  const selectedFpEvidenceContext = useMemo(() => {
    if (!selectedFpEvidenceStampId) return null;
    for (const ev of activeCase.evidence ?? []) {
      const st = (ev.stamps ?? []).find((s) => s.id === selectedFpEvidenceStampId);
      if (st) {
        return { evidence: ev, stamp: st };
      }
    }
    return null;
  }, [activeCase.evidence, selectedFpEvidenceStampId]);

  const dossierSummary = useMemo(() => {
    const locations = Array.isArray(activeCase.locations) ? activeCase.locations : [];
    const persons = Array.isArray(activeCase.persons) ? activeCase.persons : [];
    const evidence = Array.isArray(activeCase.evidence) ? activeCase.evidence : [];

    const locationCount = locations.length;
    const zoneCount = locations.filter(
      (loc) => (loc.kind ?? 'building') === 'zone'
    ).length;
    const buildingCount = locationCount - zoneCount;
    const suspectCount = persons.filter((p) => p.status === 'verdachte').length;
    const totalPersons = persons.length;
    const pendingEvidenceCount = evidence.filter(
      (ev) => !ev.visibleToPlayers || !Array.isArray(ev.stamps) || ev.stamps.length === 0
    ).length;
    const totalEvidence = evidence.length;

    return {
      locationCount,
      buildingCount,
      zoneCount,
      suspectCount,
      totalPersons,
      pendingEvidenceCount,
      totalEvidence,
    };
  }, [activeCase.locations, activeCase.persons, activeCase.evidence]);

  const updatePerson = (personId: string, patch: Partial<Person>) => {
    onUpdateDraft({
      ...activeCase,
      persons: activeCase.persons.map((p) =>
        p.id === personId ? { ...p, ...patch } : p
      ),
    });
  };

  const addPerson = () => {
    const idx = activeCase.persons.length + 1;
    const newPerson: Person = {
      id: `per-${Date.now().toString(36)}`,
      code: `PRS-${String(idx).padStart(2, '0')}`,
      name: `Nieuw Persoon ${idx}`,
      alias: '',
      age: 35,
      occupation: 'Inwoner',
      address: activeCase.locations[0]?.address ?? 'Dorpsstraat 1',
      locationId: activeCase.locations[0]?.id ?? '',
      workLocationId: '',
      workLocationCode: '',
      portraitUrl: '',
      status: 'burger',
      alibi: '',
      publicBio: '',
      policeNotes: '',
      fingerprintCode: `FP-NEW-${String(idx).padStart(2, '0')}`,
      fingerprintPattern: 'Lus',
      fingerprint: generateFingerprintPreset('Lus', idx * 9),
      isCulprit: false,
      creatorSecretNote: '',
    };
    onUpdateDraft({
      ...activeCase,
      persons: [...activeCase.persons, newPerson],
    });
    setSelectedPersonId(newPerson.id);
  };

  const deletePerson = (personId: string) => {
    const remaining = activeCase.persons.filter((p) => p.id !== personId);
    onUpdateDraft({
      ...activeCase,
      persons: remaining,
    });
    setSelectedPersonId(remaining[0]?.id ?? '');
  };

  const parsedImportRows = useMemo(
    () => parsePersonImportText(importPersonsText, activeCase.locations ?? []),
    [importPersonsText, activeCase.locations]
  );

  const personImportAiPrompt = useMemo(
    () => buildPersonImportAiPrompt(activeCase.locations ?? []),
    [activeCase.locations]
  );

  const handleCopyImportAiPrompt = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(personImportAiPrompt);
      } else {
        throw new Error('Clipboard unavailable');
      }
      setCopiedAiPrompt(true);
      setTimeout(() => setCopiedAiPrompt(false), 2500);
    } catch {
      setShowImportAiPrompt(true);
    }
  };

  const handleImportPersons = () => {
    if (parsedImportRows.length === 0) return;

    const existingPersons = replaceExistingOnImport ? [] : (activeCase.persons ?? []);
    const startIdx = existingPersons.length + 1;
    const patterns: FingerprintPattern[] = ['Lus', 'Kring', 'Samengesteld', 'Boog'];
    const batchTs = Date.now().toString(36);

    const importedPersons: Person[] = parsedImportRows.map((row, i) => {
      const idx = startIdx + i;
      const pattern = patterns[(idx - 1) % patterns.length];
      return {
        id: `per-${batchTs}-${i}`,
        code: `PRS-${String(idx).padStart(2, '0')}`,
        name: row.name,
        alias: row.alias,
        age: row.age,
        occupation: row.occupation || 'Inwoner',
        address: row.matchedLocation
          ? row.matchedLocation.address || row.matchedLocation.name
          : row.normalizedLocationCode || activeCase.locations?.[0]?.address || 'Dorpsstraat 1',
        locationId: row.matchedLocation?.id ?? '',
        workLocationId: row.matchedWorkLocation?.id ?? '',
        workLocationCode:
          row.matchedWorkLocation?.code ?? row.normalizedWorkLocationCode ?? '',
        portraitUrl: '',
        status: 'burger',
        alibi: '',
        publicBio: row.publicBio,
        policeNotes: row.policeNotes,
        fingerprintCode: `FP-IMP-${String(idx).padStart(2, '0')}`,
        fingerprintPattern: pattern,
        fingerprint: generateFingerprintPreset(pattern, idx * 11),
        isCulprit: false,
        creatorSecretNote: '',
      };
    });

    const matchedHomeCount = parsedImportRows.filter((r) => r.matchedLocation !== null).length;
    const matchedWorkCount = parsedImportRows.filter((r) => r.matchedWorkLocation !== null).length;
    const unmatchedCodes = Array.from(
      new Set([
        ...parsedImportRows
          .filter((r) => r.normalizedLocationCode && !r.matchedLocation)
          .map((r) => r.normalizedLocationCode),
        ...parsedImportRows
          .filter((r) => r.normalizedWorkLocationCode && !r.matchedWorkLocation)
          .map((r) => r.normalizedWorkLocationCode),
      ])
    );

    onUpdateDraft({
      ...activeCase,
      persons: [...existingPersons, ...importedPersons],
    });
    setSelectedPersonId(importedPersons[0].id);
    setShowImportPersonsModal(false);
    setImportPersonsText('');
    setReplaceExistingOnImport(false);
    setPersonImportMessage(
      unmatchedCodes.length > 0
        ? `${importedPersons.length} persoon/personen geïmporteerd (${matchedHomeCount} woonlocatie(s) en ${matchedWorkCount} werkgebouw(en) gekoppeld; nog niet op kaart gevonden: ${unmatchedCodes.join(', ')}).`
        : `${importedPersons.length} persoon/personen geïmporteerd (${matchedHomeCount} woonlocatie(s) en ${matchedWorkCount} werkgebouw(en) gekoppeld aan de kaart).`
    );
    setTimeout(() => setPersonImportMessage(null), 6000);
  };

  const updateEvidence = (evidenceId: string, patch: Partial<EvidenceItem>) => {
    onUpdateDraft({
      ...activeCase,
      evidence: activeCase.evidence.map((ev) =>
        ev.id === evidenceId ? { ...ev, ...patch } : ev
      ),
    });
  };

  const addEvidence = () => {
    const idx = activeCase.evidence.length + 1;
    const newEv: EvidenceItem = {
      id: `ev-${Date.now().toString(36)}`,
      code: `BW-${String(idx).padStart(2, '0')}`,
      title: `Nieuw Bewijsstuk ${idx}`,
      category: 'voorwerp',
      locationId: activeCase.locations[0]?.id ?? '',
      foundAtLabel: activeCase.locations[0]?.name ?? 'Plaats delict',
      description: 'Omschrijving van het aangetroffen bewijsmateriaal.',
      forensicReport: 'Forensisch labonderzoek gestart.',
      imageUrl: '',
      visibleToPlayers: true,
      stamps: [],
    };
    onUpdateDraft({
      ...activeCase,
      evidence: [...activeCase.evidence, newEv],
    });
    setSelectedEvidenceId(newEv.id);
    setSelectedStampId('');
  };

  const deleteEvidence = (evidenceId: string) => {
    const remaining = activeCase.evidence.filter((e) => e.id !== evidenceId);
    onUpdateDraft({
      ...activeCase,
      evidence: remaining,
    });
    setSelectedEvidenceId(remaining[0]?.id ?? '');
  };

  const addStampToEvidence = () => {
    if (!selectedEvidence) return;
    const sourcePerson =
      activeCase.persons.find((p) => p.id === stampSourcePersonId) ??
      activeCase.persons[0];
    const baseMatrix = sourcePerson
      ? createSmudgedTrace(
          sourcePerson.fingerprint,
          stampSmudge,
          stampCrop,
          selectedEvidence.stamps.length * 13 + 7
        )
      : createEmptyMatrix();

    const stampIdx = selectedEvidence.stamps.length + 1;
    const letter = String.fromCharCode(64 + stampIdx);
    const newStamp: EvidenceStamp = {
      id: `stamp-${Date.now().toString(36)}`,
      label: `Spoor ${selectedEvidence.code}${letter}`,
      personId: sourcePerson?.id ?? '',
      x: 35 + ((stampIdx * 13) % 35),
      y: 35 + ((stampIdx * 11) % 35),
      rotation: -12 + ((stampIdx * 9) % 24),
      smudgeLevel: stampSmudge,
      matrix: baseMatrix,
    };

    updateEvidence(selectedEvidence.id, {
      stamps: [...selectedEvidence.stamps, newStamp],
    });
    setSelectedStampId(newStamp.id);
  };

  const updateStamp = (stampId: string, patch: Partial<EvidenceStamp>) => {
    if (!selectedEvidence) return;
    updateEvidence(selectedEvidence.id, {
      stamps: selectedEvidence.stamps.map((s) =>
        s.id === stampId ? { ...s, ...patch } : s
      ),
    });
  };

  const deleteStamp = (stampId: string) => {
    if (!selectedEvidence) return;
    const remaining = selectedEvidence.stamps.filter((s) => s.id !== stampId);
    updateEvidence(selectedEvidence.id, { stamps: remaining });
    setSelectedStampId(remaining[0]?.id ?? '');
  };

  const openMatchGeneratorModal = () => {
    if (!selectedEvidence) return;
    const defaultPersonId =
      activeCase.persons.find((p) => p.id === stampSourcePersonId)?.id ??
      activeCase.persons[0]?.id ??
      '';
    setMatchTargetMap(defaultPersonId ? { [defaultPersonId]: 80 } : {});
    const stampIdx = selectedEvidence.stamps.length + 1;
    const letter = String.fromCharCode(64 + stampIdx);
    setMatchStampLabel(`Spoor ${selectedEvidence.code}${letter}`);
    setMatchSeed((prev) => prev + 1);
    setShowMatchGeneratorModal(true);
  };

  const generatedMatchPreview = useMemo(() => {
    const targets = activeCase.persons
      .filter((p) => Object.prototype.hasOwnProperty.call(matchTargetMap, p.id))
      .map((p) => ({
        personId: p.id,
        fingerprint: p.fingerprint,
        targetPercent: matchTargetMap[p.id] ?? 0,
      }));

    const generated = generateMatchedFingerprintTrace(targets, matchSeed);
    const allScores = activeCase.persons.map((person) => {
      const actualPercent = compareFingerprints(
        generated.matrix,
        person.fingerprint
      ).overlapScore;
      const isSelected = Object.prototype.hasOwnProperty.call(
        matchTargetMap,
        person.id
      );
      const targetPercent = isSelected ? matchTargetMap[person.id] : null;
      return {
        person,
        isSelected,
        targetPercent,
        actualPercent,
      };
    });

    return {
      ...generated,
      targetsCount: targets.length,
      allScores,
    };
  }, [activeCase.persons, matchTargetMap, matchSeed]);

  const getPrimaryMatchedPersonId = (): string => {
    let bestId = '';
    let bestTarget = -1;
    for (const p of activeCase.persons) {
      if (Object.prototype.hasOwnProperty.call(matchTargetMap, p.id)) {
        const val = matchTargetMap[p.id] ?? 0;
        if (val > bestTarget) {
          bestTarget = val;
          bestId = p.id;
        }
      }
    }
    return bestId;
  };

  const applyGeneratedMatchAsNewStamp = () => {
    if (!selectedEvidence || generatedMatchPreview.targetsCount === 0) return;
    const stampIdx = selectedEvidence.stamps.length + 1;
    const letter = String.fromCharCode(64 + stampIdx);
    const cleanLabel =
      matchStampLabel.trim() || `Spoor ${selectedEvidence.code}${letter}`;
    const newStamp: EvidenceStamp = {
      id: `stamp-${Date.now().toString(36)}`,
      label: cleanLabel,
      personId: getPrimaryMatchedPersonId(),
      x: 35 + ((stampIdx * 13) % 35),
      y: 35 + ((stampIdx * 11) % 35),
      rotation: -12 + ((stampIdx * 9) % 24),
      smudgeLevel: 0,
      matrix: cloneMatrix(generatedMatchPreview.matrix),
    };

    updateEvidence(selectedEvidence.id, {
      stamps: [...selectedEvidence.stamps, newStamp],
    });
    setSelectedStampId(newStamp.id);
    setShowMatchGeneratorModal(false);
  };

  const replaceSelectedStampWithMatch = () => {
    if (
      !selectedEvidence ||
      !selectedStamp ||
      generatedMatchPreview.targetsCount === 0
    ) {
      return;
    }
    updateStamp(selectedStamp.id, {
      personId: getPrimaryMatchedPersonId(),
      matrix: cloneMatrix(generatedMatchPreview.matrix),
      smudgeLevel: 0,
    });
    setShowMatchGeneratorModal(false);
  };

  const handleImageUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    onDataUrl: (url: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const img = new Image();
      img.onload = () => {
        const maxDim = 420;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          onDataUrl(reader.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        onDataUrl(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = () => onDataUrl(reader.result as string);
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const mirrorFingerprint = (matrix: number[]): number[] => {
    const out = createEmptyMatrix();
    for (let y = 0; y < FP_ROWS; y++) {
      for (let x = 0; x < FP_COLS; x++) {
        out[y * FP_COLS + (FP_COLS - 1 - x)] = matrix[y * FP_COLS + x] ?? 0;
      }
    }
    return out;
  };

  return (
    <div className="space-y-6">
      {/* Studio Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F151D]">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="maker-case-select" className="sr-only">
            Kies actief dossier
          </label>
          <select
            id="maker-case-select"
            value={activeCase.id}
            onChange={(e) => onSelectCase(e.target.value)}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12] text-slate-900 dark:text-white"
          >
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.title} ({c.status === 'published' ? 'Gepubliceerd' : 'Concept'})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onCreateCase}
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nieuw dossier</span>
          </button>

          <button
            type="button"
            onClick={() => onDuplicateCase(activeCase)}
            disabled={isSaving}
            title="Kopieer de volledige zaak (kaart, personen, bewijsstukken en instellingen) als nieuw dossier"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Zaak kopiëren</span>
          </button>

          <span className="text-xs text-slate-500 dark:text-slate-400">
            {activeCase.locations.length} locaties · {activeCase.persons.length} personen ·{' '}
            {activeCase.evidence.length} bewijsstukken
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {saveMessage && (
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              {saveMessage}
            </span>
          )}
          {isAdmin && isDirty && !saveMessage && (
            <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
              Wordt elke 5s automatisch opgeslagen
            </span>
          )}
          {!isAdmin && isDirty && !saveMessage && (
            <span className="text-xs font-medium text-sky-600 dark:text-sky-400">
              Lokale bewerking — dien in ter goedkeuring
            </span>
          )}

          {isAdmin && pendingProposals.length > 0 && (
            <button
              type="button"
              onClick={() => onChangeTab('dossier')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-amber-500/50 bg-amber-500/15 text-amber-800 dark:text-amber-200 hover:bg-amber-500/25 transition-colors whitespace-nowrap shrink-0"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{pendingProposals.length} voorstel(len) keuren</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenPrintDossier}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Papieren Dossier</span>
          </button>

          {isAdmin ? (
            <button
              type="button"
              onClick={() => onSaveCase()}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Opslaan...' : 'Dossier opslaan'}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => {
                setProposalSubmitError(null);
                setProposalSummaryInput('');
                setShowSubmitProposalModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Indienen...' : 'Voorstel indienen bij beheerder'}</span>
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: DOSSIER SETTINGS */}
      {activeTab === 'dossier' && (
        <div className="space-y-4">
          {!isAdmin && (
            <div className="p-4 rounded-xl border border-sky-500/40 bg-sky-500/10 flex flex-wrap items-center justify-between gap-3 text-xs text-sky-900 dark:text-sky-200">
              <div className="flex items-start gap-2.5">
                <UserCog className="w-4 h-4 text-sky-500 mt-0.5 shrink-0" />
                <div>
                  <div className="font-bold">
                    Co-maker modus (wijzigingen vereisen goedkeuring)
                  </div>
                  <p className="mt-0.5 text-sky-800 dark:text-sky-300">
                    Je kunt in alle tabbladen de zaak, kaart, personen en bewijsstukken aanpassen.
                    Klik daarna rechtsboven op{' '}
                    <strong>Voorstel indienen bij beheerder</strong> zodat{' '}
                    <strong>teisco181@gmail.com</strong> jouw wijzigingen kan goedkeuren.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setProposalSubmitError(null);
                  setProposalSummaryInput('');
                  setShowSubmitProposalModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 text-white shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Voorstel indienen</span>
              </button>
            </div>
          )}

          <div
            aria-label="Dossieroverzicht"
            className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F151D]"
          >
            <button
              type="button"
              onClick={() => onChangeTab('kaart')}
              className="flex items-center gap-3 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#090D12] hover:border-emerald-500/40 hover:bg-emerald-500/5 transition-colors text-left"
            >
              <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Locaties
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                    {dossierSummary.locationCount}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {dossierSummary.buildingCount} gebouwen · {dossierSummary.zoneCount} POV
                  </span>
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onChangeTab('personen')}
              className="flex items-center gap-3 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#090D12] hover:border-rose-500/40 hover:bg-rose-500/5 transition-colors text-left"
            >
              <div className="w-8 h-8 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Verdachten
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                    {dossierSummary.suspectCount}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    van {dossierSummary.totalPersons} personen
                  </span>
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onChangeTab('bewijsstukken')}
              className="flex items-center gap-3 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#090D12] hover:border-amber-500/40 hover:bg-amber-500/5 transition-colors text-left"
            >
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                  dossierSummary.pendingEvidenceCount > 0
                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                    : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                }`}
              >
                <Package className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Openstaande bewijsstukken
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                    {dossierSummary.pendingEvidenceCount}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {dossierSummary.pendingEvidenceCount === 0
                      ? `alle ${dossierSummary.totalEvidence} gereed`
                      : `van ${dossierSummary.totalEvidence} (verborgen/zonder spoor)`}
                  </span>
                </div>
              </div>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F151D] space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  01. Dossierconfiguratie &amp; Briefing
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Beheer het hoofdverhaal en de publicatiestatus voor spelers.
                </p>
              </div>
              <button
                type="button"
                disabled={isSaving}
                onClick={async () => {
                  const nextCase: CaseFile = {
                    ...activeCase,
                    status: activeCase.status === 'published' ? 'draft' : 'published',
                  };
                  onUpdateDraft(nextCase);
                  if (isAdmin) {
                    await onSaveCase(nextCase);
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                  activeCase.status === 'published'
                    ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/10 border-amber-500/40 text-amber-700 dark:text-amber-300'
                }`}
              >
                {activeCase.status === 'published' ? (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    <span>Gepubliceerd voor spelers</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Concept (klik om te publiceren)</span>
                  </>
                )}
              </button>
            </div>

            {activeCase.status !== 'published' && (
              <div className="p-3.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200">
                Dit dossier staat op <strong>Concept</strong>. Spelers kunnen de toegangscode pas
                gebruiken nadat je rechtsboven op <strong>Concept (klik om te publiceren)</strong>{' '}
                hebt geklikt.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Dossiercode
                </label>
                <input
                  type="text"
                  value={activeCase.code}
                  onChange={(e) => onUpdateDraft({ ...activeCase, code: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Speler toegangscode
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={activeCase.joinCode ?? activeCase.code}
                    onChange={(e) =>
                      onUpdateDraft({
                        ...activeCase,
                        joinCode: e.target.value.toUpperCase(),
                      })
                    }
                    placeholder="bijv. ZAAK-047"
                    className="w-full px-3 py-2 text-sm font-mono uppercase rounded-lg border border-emerald-500/40 dark:border-emerald-500/40 bg-slate-50 dark:bg-[#090D12]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = (activeCase.joinCode || activeCase.code).trim();
                      navigator.clipboard?.writeText(val).catch(() => {});
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 2000);
                    }}
                    aria-label="Kopieer toegangscode"
                    className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                  >
                    {copiedCode ? (
                      <Check className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Titel van het mysterie
                </label>
                <input
                  type="text"
                  value={activeCase.title}
                  onChange={(e) => onUpdateDraft({ ...activeCase, title: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Naam van dorp / stad
                </label>
                <input
                  type="text"
                  value={activeCase.townName}
                  onChange={(e) =>
                    onUpdateDraft({ ...activeCase, townName: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Ondertitel
                </label>
                <input
                  type="text"
                  value={activeCase.subtitle}
                  onChange={(e) =>
                    onUpdateDraft({ ...activeCase, subtitle: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Politiebriefing &amp; Verhaal
              </label>
              <textarea
                rows={5}
                value={activeCase.briefing}
                onChange={(e) =>
                  onUpdateDraft({ ...activeCase, briefing: e.target.value })
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12] leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Instructie voor op het uitgeprinte papieren dossier
              </label>
              <textarea
                rows={3}
                value={activeCase.printedDossierGuide}
                onChange={(e) =>
                  onUpdateDraft({
                    ...activeCase,
                    printedDossierGuide: e.target.value,
                  })
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
              />
            </div>
          </div>

          <aside className="lg:col-span-4 space-y-6">
            {/* Communities: Reuse complete map + persons across cases */}
            <div className="p-5 rounded-xl border border-emerald-500/30 bg-white dark:bg-[#0F151D] space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-emerald-500" />
                    <span>Communities (Dorp + Personen)</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Gebruik dezelfde dorpskaart en vaste bewoners opnieuw voor meerdere dossiers.
                  </p>
                </div>
              </div>

              {communities.length > 0 && (
                <div className="space-y-2.5 p-3 rounded-lg bg-slate-50 dark:bg-[#090D12] border border-slate-200 dark:border-slate-800">
                  <label
                    htmlFor="maker-community-select"
                    className="block text-[11px] font-medium text-slate-500"
                  >
                    Opgeslagen community ({communities.length})
                  </label>
                  <select
                    id="maker-community-select"
                    value={selectedCommunity?.id ?? ''}
                    onChange={(e) => {
                      setSelectedCommunityId(e.target.value);
                      setConfirmDeleteCommunity(false);
                    }}
                    className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F151D]"
                  >
                    {communities.map((comm) => (
                      <option key={comm.id} value={comm.id}>
                        {comm.name} ({comm.persons.length} pers. · {comm.locations.length} loc.)
                      </option>
                    ))}
                  </select>

                  {selectedCommunity && (
                    <>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {selectedCommunity.townName}
                        </span>{' '}
                        · {selectedCommunity.mapCols}×{selectedCommunity.mapRows} raster
                        {selectedCommunity.description
                          ? ` — ${selectedCommunity.description}`
                          : ''}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          disabled={communityBusy}
                          onClick={() => {
                            onApplyCommunity(selectedCommunity);
                            setCommunityMessage(
                              `Community "${selectedCommunity.name}" geladen in dit dossier.`
                            );
                            setTimeout(() => setCommunityMessage(null), 3500);
                          }}
                          className="px-2.5 py-2 text-xs font-medium rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
                        >
                          Inladen in dit dossier
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            disabled={communityBusy}
                            onClick={async () => {
                              setCommunityBusy(true);
                              try {
                                await onCreateCaseFromCommunity(selectedCommunity);
                              } finally {
                                setCommunityBusy(false);
                              }
                            }}
                            className="px-2.5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50"
                          >
                            Nieuw dossier maken
                          </button>
                        )}
                      </div>

                      {isAdmin && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200 dark:border-slate-800">
                          <button
                            type="button"
                            disabled={communityBusy}
                            onClick={async () => {
                              setCommunityBusy(true);
                              try {
                                await onUpdateCommunity(selectedCommunity.id);
                                setCommunityMessage(
                                  `Community "${selectedCommunity.name}" bijgewerkt.`
                                );
                                setTimeout(() => setCommunityMessage(null), 3000);
                              } finally {
                                setCommunityBusy(false);
                              }
                            }}
                            className="text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline disabled:opacity-50"
                          >
                            Huidige kaart + personen opslaan in &quot;{selectedCommunity.name}&quot;
                          </button>

                          {!confirmDeleteCommunity ? (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteCommunity(true)}
                              className="text-[11px] text-rose-600 dark:text-rose-400 hover:underline"
                            >
                              Verwijder
                            </button>
                          ) : (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={communityBusy}
                                onClick={async () => {
                                  setCommunityBusy(true);
                                  try {
                                    await onDeleteCommunity(selectedCommunity.id);
                                    setConfirmDeleteCommunity(false);
                                  } finally {
                                    setCommunityBusy(false);
                                  }
                                }}
                                className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline"
                              >
                                Bevestig verwijderen
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCommunity(false)}
                                className="text-[11px] text-slate-500 hover:underline"
                              >
                                Annuleer
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {isAdmin && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const clean = newCommunityName.trim();
                    if (!clean) return;
                    setCommunityBusy(true);
                    try {
                      await onSaveNewCommunity(clean, newCommunityDesc.trim());
                      setNewCommunityName('');
                      setNewCommunityDesc('');
                      setCommunityMessage(`Community "${clean}" opgeslagen in Firestore.`);
                      setTimeout(() => setCommunityMessage(null), 3500);
                    } finally {
                      setCommunityBusy(false);
                    }
                  }}
                  className="space-y-2"
                >
                  <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Nieuwe community opslaan vanuit dit dossier
                  </div>
                  <input
                    type="text"
                    value={newCommunityName}
                    onChange={(e) => setNewCommunityName(e.target.value)}
                    placeholder="Naam, bijv. Kraaiendonk Seizoen 2"
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                  />
                  <input
                    type="text"
                    value={newCommunityDesc}
                    onChange={(e) => setNewCommunityDesc(e.target.value)}
                    placeholder="Korte omschrijving (optioneel)"
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                  />
                  <button
                    type="submit"
                    disabled={communityBusy || !newCommunityName.trim()}
                    className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 disabled:opacity-50"
                  >
                    {communityBusy ? 'Opslaan...' : 'Kaart + personen opslaan als Community'}
                  </button>
                </form>
              )}

              {communityMessage && (
                <div className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  {communityMessage}
                </div>
              )}
            </div>

            {isAdmin && (onExportBackup || onImportBackup) && (
              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F151D] space-y-3">
                <div className="flex items-start gap-2">
                  <Database className="w-4 h-4 text-sky-500 mt-0.5 shrink-0" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Cloud &amp; Backup (GitHub-veilig)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Alle kaarten, dossiers en communities staan in Cloud Firestore en blijven
                      behouden bij een GitHub-upload. Maak optioneel een extra JSON-kopie.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {onExportBackup && (
                    <button
                      type="button"
                      disabled={backupBusy}
                      onClick={() => {
                        const bundle = onExportBackup();
                        const blob = new Blob([JSON.stringify(bundle, null, 2)], {
                          type: 'application/json',
                        });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `teiscomysterics-backup-${new Date()
                          .toISOString()
                          .slice(0, 10)}.json`;
                        a.click();
                        URL.revokeObjectURL(url);
                        setBackupMessage('Backup gedownload.');
                        setTimeout(() => setBackupMessage(null), 3500);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Backup opslaan</span>
                    </button>
                  )}

                  {onImportBackup && (
                    <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 text-white cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{backupBusy ? 'Importeren...' : 'Backup laden'}</span>
                      <input
                        type="file"
                        accept=".json,application/json"
                        className="sr-only"
                        disabled={backupBusy}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          setBackupBusy(true);
                          setBackupMessage(null);
                          try {
                            const text = await file.text();
                            const parsed = JSON.parse(text) as BackupBundle;
                            const res = await onImportBackup(parsed);
                            setBackupMessage(
                              `Hersteld: ${res.casesAdded} dossiers, ${res.mapsAdded} kaarten, ${res.communitiesAdded} communities toegevoegd.`
                            );
                          } catch (err) {
                            setBackupMessage(
                              err instanceof Error
                                ? err.message
                                : 'Ongeldig backup-bestand.'
                            );
                          } finally {
                            setBackupBusy(false);
                            setTimeout(() => setBackupMessage(null), 5000);
                          }
                        }}
                      />
                    </label>
                  )}
                </div>

                {backupMessage && (
                  <div className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    {backupMessage}
                  </div>
                )}
              </div>
            )}

            <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F151D] space-y-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Snelle Bouwstappen
              </h3>
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => onChangeTab('kaart')}
                  className="w-full text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-emerald-500/60 bg-slate-50 dark:bg-[#090D12] transition-colors"
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    1. Dorpskaart inrichten
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Teken wegen, water en gebouwen op het raster.
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTab('personen')}
                  className="w-full text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-emerald-500/60 bg-slate-50 dark:bg-[#090D12] transition-colors"
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    2. Personen toevoegen
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Voeg verdachten, adressen en alibi&apos;s toe.
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTab('vingerafdrukken')}
                  className="w-full text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-emerald-500/60 bg-slate-50 dark:bg-[#090D12] transition-colors"
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    3. Pixel-vingerafdrukken tekenen
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Ontwerp unieke vingerafdrukken op het pixelscherm.
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTab('bewijsstukken')}
                  className="w-full text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-emerald-500/60 bg-slate-50 dark:bg-[#090D12] transition-colors"
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    4. Bewijsstukken &amp; Sporen zetten
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Zet vingerafdrukken op bewijsmateriaal voor het spel.
                  </div>
                </button>
              </div>
            </div>

            {isAdmin && cases.length > 1 && (
              <div className="p-5 rounded-xl border border-rose-500/30 bg-white dark:bg-[#0F151D] space-y-3">
                <h3 className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                  Dossier verwijderen
                </h3>
                {!confirmDeleteCase ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteCase(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Dit dossier verwijderen</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        setConfirmDeleteCase(false);
                        await onDeleteCase(activeCase.id);
                      }}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 text-white"
                    >
                      Bevestig verwijderen
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCase(false)}
                      className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700"
                    >
                      Annuleren
                    </button>
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>

          {/* ADMIN: Pending Approvals + Role Management */}
          {isAdmin ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Approval Queue */}
              <div className="lg:col-span-7 p-6 rounded-xl border border-amber-500/30 bg-white dark:bg-[#0F151D] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-amber-500" />
                      <span>
                        Goedkeuringswachtrij ({pendingProposals.length} in afwachting)
                      </span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Voorstellen van co-makers (zoals een ChatGPT-account) komen pas live nadat jij
                      ze goedkeurt.
                    </p>
                  </div>
                </div>

                {caseProposals.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg">
                    Er zijn nog geen wijzigingsvoorstellen ingediend door co-makers.
                  </div>
                ) : (
                  <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                    {caseProposals.map((proposal) => {
                      const isPending = proposal.status === 'pending';
                      const noteVal = proposalNotes[proposal.id] ?? '';
                      const isBusy = proposalBusyId === proposal.id;
                      return (
                        <div
                          key={proposal.id}
                          className={`p-4 rounded-xl border space-y-3 ${
                            isPending
                              ? 'border-amber-500/50 bg-amber-500/5'
                              : proposal.status === 'approved'
                                ? 'border-emerald-500/30 bg-emerald-500/5'
                                : 'border-rose-500/30 bg-rose-500/5'
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-bold text-slate-900 dark:text-white">
                                  {proposal.submittedByName}
                                </span>
                                <span className="text-[11px] font-mono text-slate-500">
                                  · {proposal.targetCode} — {proposal.targetTitle}
                                </span>
                              </div>
                              <p className="text-xs text-slate-700 dark:text-slate-300 mt-1">
                                {proposal.summary}
                              </p>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono">
                                Voorstel bevat: {proposal.proposedCase.locations.length} locaties ·{' '}
                                {proposal.proposedCase.persons.length} personen ·{' '}
                                {proposal.proposedCase.evidence.length} bewijsstukken · Status:{' '}
                                {proposal.proposedCase.status === 'published'
                                  ? 'Gepubliceerd'
                                  : 'Concept'}
                              </div>
                            </div>

                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded border shrink-0 ${
                                isPending
                                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                  : proposal.status === 'approved'
                                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : 'border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              {isPending ? (
                                <>
                                  <Clock className="w-3 h-3" />
                                  <span>Wacht op goedkeuring</span>
                                </>
                              ) : proposal.status === 'approved' ? (
                                <>
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>Goedgekeurd</span>
                                </>
                              ) : (
                                <>
                                  <XCircle className="w-3 h-3" />
                                  <span>Afgewezen</span>
                                </>
                              )}
                            </span>
                          </div>

                          {!isPending && proposal.reviewNote && (
                            <div className="text-[11px] text-slate-600 dark:text-slate-400 italic">
                              Jouw opmerking: &ldquo;{proposal.reviewNote}&rdquo;
                            </div>
                          )}

                          {isPending ? (
                            <div className="space-y-2 pt-1">
                              <input
                                type="text"
                                value={noteVal}
                                onChange={(e) =>
                                  setProposalNotes((prev) => ({
                                    ...prev,
                                    [proposal.id]: e.target.value,
                                  }))
                                }
                                placeholder="Optionele toelichting bij goedkeuring/afwijzing..."
                                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#090D12]"
                              />
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => onPreviewProposal(proposal)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F151D] hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Bekijken in Studio</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy || isSaving}
                                  onClick={async () => {
                                    setProposalBusyId(proposal.id);
                                    try {
                                      await onApproveProposal(proposal, noteVal);
                                    } finally {
                                      setProposalBusyId(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>
                                    {isBusy ? 'Verwerken...' : 'Goedkeuren & Doorvoeren'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy || isSaving}
                                  onClick={async () => {
                                    setProposalBusyId(proposal.id);
                                    try {
                                      await onRejectProposal(proposal, noteVal);
                                    } finally {
                                      setProposalBusyId(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>Afwijzen</span>
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex justify-end">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={async () => {
                                  setProposalBusyId(proposal.id);
                                  try {
                                    await onDeleteProposal(proposal.id);
                                  } finally {
                                    setProposalBusyId(null);
                                  }
                                }}
                                className="text-[11px] text-slate-400 hover:text-rose-500"
                              >
                                Melding verwijderen
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* User Role Manager */}
              <div className="lg:col-span-5 p-6 rounded-xl border border-sky-500/30 bg-white dark:bg-[#0F151D] space-y-4">
                <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <UserCog className="w-4 h-4 text-sky-500" />
                    <span>Gebruikers &amp; Rollen Beheren</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Geef een account (zoals een ChatGPT-account) de rol{' '}
                    <strong>Co-maker (met goedkeuring)</strong> zodat die zaken mag voorbereiden
                    terwijl alleen jij (teisco181@gmail.com) goedkeurt.
                  </p>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Zoek accountnaam (bijv. chatgpt)..."
                    className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                  />
                </div>

                {roleMessage && (
                  <div className="p-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-xs text-emerald-700 dark:text-emerald-300">
                    {roleMessage}
                  </div>
                )}

                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {filteredUserAccounts.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-500">
                      Geen accounts gevonden.
                    </div>
                  ) : (
                    filteredUserAccounts.map((acc) => {
                      const isSelf = acc.uid === currentUser.id;
                      const busy = roleBusyUid === acc.uid;
                      return (
                        <div
                          key={acc.uid}
                          className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090D12]"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {acc.displayName}
                              {isSelf && (
                                <span className="ml-1.5 text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                                  (jij)
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-slate-500 truncate">
                              ID: {acc.uid.slice(0, 12)}…
                            </div>
                          </div>

                          <select
                            aria-label={`Rol voor ${acc.displayName}`}
                            value={acc.role}
                            disabled={isSelf || busy}
                            onChange={async (e) => {
                              const nextRole = e.target.value as UserRole;
                              setRoleBusyUid(acc.uid);
                              setRoleMessage(null);
                              try {
                                await onChangeUserRole(acc.uid, nextRole);
                                const roleLabel =
                                  nextRole === 'admin'
                                    ? 'Beheerder'
                                    : nextRole === 'editor'
                                      ? 'Co-maker (met goedkeuring)'
                                      : 'Speler';
                                setRoleMessage(
                                  `Rol van ${acc.displayName} aangepast naar ${roleLabel}.`
                                );
                                setTimeout(() => setRoleMessage(null), 4000);
                              } catch (err) {
                                setRoleMessage(
                                  err instanceof Error
                                    ? err.message
                                    : 'Rol wijzigen mislukt.'
                                );
                              } finally {
                                setRoleBusyUid(null);
                              }
                            }}
                            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F151D] disabled:opacity-60"
                          >
                            <option value="player">Speler</option>
                            <option value="editor">Co-maker (met goedkeuring)</option>
                            <option value="admin">Beheerder</option>
                          </select>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* EDITOR: Own Submitted Proposals Status */
            <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F151D] space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Send className="w-4 h-4 text-sky-500" />
                  <span>Mijn ingediende wijzigingsvoorstellen ({myProposals.length})</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Zodra beheerder teisco181@gmail.com jouw voorstel goedkeurt, worden de aanpassingen
                  direct zichtbaar in de echte zaak.
                </p>
              </div>

              {myProposals.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg">
                  Je hebt nog geen voorstellen ingediend. Pas iets aan in de Studio en klik op{' '}
                  <strong>Voorstel indienen bij beheerder</strong>.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {myProposals.map((prop) => (
                    <div
                      key={prop.id}
                      className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090D12] space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono font-semibold text-slate-900 dark:text-white truncate">
                          {prop.targetCode} — {prop.targetTitle}
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                            prop.status === 'pending'
                              ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                              : prop.status === 'approved'
                                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {prop.status === 'pending'
                            ? 'In afwachting'
                            : prop.status === 'approved'
                              ? 'Goedgekeurd'
                              : 'Afgewezen'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {prop.summary}
                      </p>
                      {prop.reviewNote && (
                        <p className="text-[11px] text-slate-500 italic">
                          Reactie beheerder: &ldquo;{prop.reviewNote}&rdquo;
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: KAARTBOUWER */}
      {activeTab === 'kaart' && (
        <TownMapView
          caseFile={activeCase}
          editable
          focusLocationId={focusMapLocationId}
          onUpdateCase={onUpdateDraft}
          onSelectPerson={(person) => {
            setSelectedPersonId(person.id);
            onChangeTab('personen');
          }}
          mapTemplates={mapTemplates}
          onSaveNewMapTemplate={isAdmin ? onSaveNewMapTemplate : undefined}
          onUpdateMapTemplate={isAdmin ? onUpdateMapTemplate : undefined}
          onApplyMapTemplate={onApplyMapTemplate}
          onDeleteMapTemplate={isAdmin ? onDeleteMapTemplate : undefined}
        />
      )}

      {/* TAB 3: PERSONEN */}
      {activeTab === 'personen' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F151D] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Personen ({activeCase.persons.length})
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowImportPersonsModal(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Importeren</span>
                </button>
                <button
                  type="button"
                  onClick={addPerson}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Toevoegen</span>
                </button>
              </div>
            </div>

            {personImportMessage && (
              <div className="p-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-[11px] text-emerald-700 dark:text-emerald-300 leading-relaxed">
                {personImportMessage}
              </div>
            )}

            {activeCase.persons.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                Nog geen personen aangemaakt.
              </p>
            ) : (
              <div className="space-y-2">
                {activeCase.persons.map((person) => {
                  const workLoc = resolvePersonWorkLocation(person, activeCase.locations ?? []);
                  return (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() => setSelectedPersonId(person.id)}
                      className={`w-full flex items-center gap-3 p-2.5 rounded-lg border text-left transition-colors ${
                        selectedPerson?.id === person.id
                          ? 'border-emerald-500 bg-emerald-500/10'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090D12] hover:border-slate-400'
                      }`}
                    >
                      <PersonAvatar src={person.portraitUrl} name={person.name} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {person.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {person.code} · {person.occupation}
                          {workLoc ? ` (${workLoc.code})` : ''} · {person.status}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-8 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F151D]">
            {!selectedPerson ? (
              <div className="py-16 text-center text-sm text-slate-500">
                Selecteer een persoon of voeg er een toe om te bewerken.
              </div>
            ) : (() => {
              const selectedHomeLoc = resolvePersonHomeLocation(
                selectedPerson,
                activeCase.locations ?? []
              );
              const selectedWorkLoc = resolvePersonWorkLocation(
                selectedPerson,
                activeCase.locations ?? []
              );
              return (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-4">
                    <PersonAvatar
                      src={selectedPerson.portraitUrl}
                      name={selectedPerson.name}
                      size="lg"
                    />
                    <div>
                      <div className="font-mono text-xs text-emerald-600 dark:text-emerald-400">
                        {selectedPerson.code} · {selectedPerson.fingerprintCode}
                      </div>
                      <h3 className="text-xl font-bold text-slate-900 dark:text-white">
                        {selectedPerson.name}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {selectedPerson.occupation} · {selectedPerson.address}
                      </p>
                      {(selectedHomeLoc || selectedWorkLoc || selectedPerson.workLocationCode) && (
                        <div className="flex flex-wrap items-center gap-2 mt-1.5">
                          {selectedHomeLoc && (
                            <button
                              type="button"
                              onClick={() => {
                                setFocusMapLocationId(selectedHomeLoc.id);
                                onChangeTab('kaart');
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors"
                            >
                              <MapPin className="w-3 h-3" />
                              <span>Woont: {selectedHomeLoc.code} — {selectedHomeLoc.name}</span>
                            </button>
                          )}
                          {selectedWorkLoc ? (
                            <button
                              type="button"
                              onClick={() => {
                                setFocusMapLocationId(selectedWorkLoc.id);
                                onChangeTab('kaart');
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md border border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 transition-colors"
                            >
                              <Briefcase className="w-3 h-3" />
                              <span>Werkt bij: {selectedWorkLoc.code} — {selectedWorkLoc.name}</span>
                            </button>
                          ) : selectedPerson.workLocationCode ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono rounded-md border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                              <Briefcase className="w-3 h-3" />
                              <span>Werkgebouw: {selectedPerson.workLocationCode} (nog niet op kaart)</span>
                            </span>
                          ) : null}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onChangeTab('vingerafdrukken')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Fingerprint className="w-4 h-4 text-emerald-500" />
                      <span>Vingerafdruk tekenen</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => deletePerson(selectedPerson.id)}
                      aria-label="Verwijder persoon"
                      className="p-2 rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Volledige naam
                    </label>
                    <input
                      type="text"
                      value={selectedPerson.name}
                      onChange={(e) =>
                        updatePerson(selectedPerson.id, { name: e.target.value })
                      }
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Alias / Bijnaam
                    </label>
                    <input
                      type="text"
                      value={selectedPerson.alias}
                      onChange={(e) =>
                        updatePerson(selectedPerson.id, { alias: e.target.value })
                      }
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Leeftijd
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={120}
                      value={selectedPerson.age}
                      onChange={(e) =>
                        updatePerson(selectedPerson.id, {
                          age: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Beroep / Rol
                    </label>
                    <input
                      type="text"
                      value={selectedPerson.occupation}
                      onChange={(e) =>
                        updatePerson(selectedPerson.id, { occupation: e.target.value })
                      }
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Status in dossier
                    </label>
                    <select
                      value={selectedPerson.status}
                      onChange={(e) =>
                        updatePerson(selectedPerson.id, {
                          status: e.target.value as PersonStatus,
                        })
                      }
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                    >
                      <option value="verdachte">Verdachte</option>
                      <option value="getuige">Getuige</option>
                      <option value="slachtoffer">Slachtoffer</option>
                      <option value="burger">Burger / Inwoner</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Woonlocatie (kaart)
                    </label>
                    <select
                      value={selectedPerson.locationId}
                      onChange={(e) => {
                        const loc = activeCase.locations.find(
                          (l) => l.id === e.target.value
                        );
                        updatePerson(selectedPerson.id, {
                          locationId: e.target.value,
                          address: loc ? loc.address : selectedPerson.address,
                        });
                      }}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                    >
                      <option value="">Geen gekoppelde woonlocatie</option>
                      {activeCase.locations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.code} — {loc.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Werkgebouw (beroep)
                    </label>
                    <select
                      value={selectedWorkLoc?.id ?? selectedPerson.workLocationId ?? ''}
                      onChange={(e) => {
                        const loc = activeCase.locations.find(
                          (l) => l.id === e.target.value
                        );
                        updatePerson(selectedPerson.id, {
                          workLocationId: e.target.value,
                          workLocationCode: loc ? loc.code : '',
                        });
                      }}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                    >
                      <option value="">Geen werkgebouw</option>
                      {activeCase.locations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.code} — {loc.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Adresregel
                    </label>
                    <input
                      type="text"
                      value={selectedPerson.address}
                      onChange={(e) =>
                        updatePerson(selectedPerson.id, { address: e.target.value })
                      }
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Portret kiezen of uploaden
                    </label>
                    <div className="flex items-center gap-2">
                      <select
                        value={
                          PRESET_PORTRAITS.some(
                            (p) => p.url === selectedPerson.portraitUrl
                          )
                            ? selectedPerson.portraitUrl
                            : ''
                        }
                        onChange={(e) =>
                          updatePerson(selectedPerson.id, {
                            portraitUrl: e.target.value,
                          })
                        }
                        className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                      >
                        <option value="">Geen afbeelding (initialen)</option>
                        {PRESET_PORTRAITS.map((p) => (
                          <option key={p.url} value={p.url}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                      <label className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) =>
                            handleImageUpload(e, (url) =>
                              updatePerson(selectedPerson.id, { portraitUrl: url })
                            )
                          }
                        />
                      </label>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Alibi / Verklaring
                  </label>
                  <textarea
                    rows={2}
                    value={selectedPerson.alibi}
                    onChange={(e) =>
                      updatePerson(selectedPerson.id, { alibi: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Openbare achtergrond (voor spelers)
                    </label>
                    <textarea
                      rows={3}
                      value={selectedPerson.publicBio}
                      onChange={(e) =>
                        updatePerson(selectedPerson.id, { publicBio: e.target.value })
                      }
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Politie-aantekeningen (voor spelers)
                    </label>
                    <textarea
                      rows={3}
                      value={selectedPerson.policeNotes}
                      onChange={(e) =>
                        updatePerson(selectedPerson.id, { policeNotes: e.target.value })
                      }
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                    />
                  </div>
                </div>

                {/* Creator-only secret block */}
                <div className="p-4 rounded-lg border border-amber-500/30 bg-amber-500/5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                      Alleen voor de Maker (niet zichtbaar voor spelers)
                    </span>
                    <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedPerson.isCulprit)}
                        onChange={(e) =>
                          updatePerson(selectedPerson.id, {
                            isCulprit: e.target.checked,
                          })
                        }
                        className="rounded border-slate-400 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>Is de dader</span>
                    </label>
                  </div>
                  <input
                    type="text"
                    value={selectedPerson.creatorSecretNote ?? ''}
                    onChange={(e) =>
                      updatePerson(selectedPerson.id, {
                        creatorSecretNote: e.target.value,
                      })
                    }
                    placeholder="Geheime spelleider-notitie over dit personage..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-amber-500/30 bg-white dark:bg-[#090D12]"
                  />
                </div>
              </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* TAB 4: PIXELSCHERM VINGERAFDRUK STUDIO */}
      {activeTab === 'vingerafdrukken' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F151D] space-y-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                03. Vingerafdrukstudio (Pixelscherm)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Zoek of groepeer vingerafdrukken per persoon, verdachte of bewijsstuk.
              </p>
            </div>

            {/* Search + Pattern Filter */}
            <div className="space-y-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={fpSearch}
                  onChange={(e) => setFpSearch(e.target.value)}
                  placeholder="Zoek naam, spoorcode, patroon of bewijsstuk..."
                  className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12] text-slate-900 dark:text-white placeholder:text-slate-400"
                />
              </div>

              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090D12] border border-slate-200 dark:border-slate-800">
                {(
                  [
                    { id: 'all', label: 'Personen' },
                    { id: 'suspects', label: 'Verdachten' },
                    { id: 'evidence', label: 'Bewijsstukken' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setFpGroupMode(mode.id)}
                    className={`px-2 py-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                      fpGroupMode === mode.id
                        ? 'bg-white dark:bg-[#17202B] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="fp-pattern-filter"
                  className="text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0"
                >
                  Patroon:
                </label>
                <select
                  id="fp-pattern-filter"
                  value={fpPatternFilter}
                  onChange={(e) =>
                    setFpPatternFilter(e.target.value as 'all' | FingerprintPattern)
                  }
                  className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                >
                  <option value="all">Alle patronen</option>
                  <option value="Kring">Kring (Whorl)</option>
                  <option value="Lus">Lus (Loop)</option>
                  <option value="Boog">Boog (Arch)</option>
                  <option value="Samengesteld">Samengesteld</option>
                </select>
              </div>
            </div>

            {fpGroupMode === 'evidence' ? (
              <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                {filteredFpEvidenceGroups.length === 0 ? (
                  <p className="text-xs text-slate-500 py-8 text-center">
                    Geen bewijsstukken of sporen gevonden voor deze filter.
                  </p>
                ) : (
                  filteredFpEvidenceGroups.map(({ evidence, items }) => (
                    <div
                      key={evidence.id}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090D12] overflow-hidden"
                    >
                      <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-100/80 dark:bg-[#0D131B]">
                        <div className="min-w-0">
                          <span className="font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                            {evidence.code}
                          </span>
                          <span className="text-xs font-semibold text-slate-900 dark:text-white ml-1.5 truncate">
                            {evidence.title}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-slate-500 shrink-0">
                          {items.length} spoor
                        </span>
                      </div>

                      {items.length === 0 ? (
                        <div className="px-3 py-2.5 text-[11px] text-slate-500">
                          Geen overeenkomende sporen op dit bewijsstuk.
                        </div>
                      ) : (
                        <div className="p-2 space-y-1.5">
                          {items.map(({ stamp, person }) => {
                            const isActive =
                              selectedFpEvidenceStampId === stamp.id ||
                              (!selectedFpEvidenceStampId &&
                                person?.id === selectedPerson?.id);
                            return (
                              <button
                                key={stamp.id}
                                type="button"
                                onClick={() => {
                                  if (person) {
                                    setSelectedPersonId(person.id);
                                  }
                                  setSelectedFpEvidenceStampId(stamp.id);
                                }}
                                className={`w-full flex items-center justify-between gap-2.5 p-2 rounded-md border text-left transition-colors ${
                                  isActive
                                    ? 'border-emerald-500 bg-emerald-500/10'
                                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F151D] hover:border-slate-400'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                    {stamp.label}
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                                    {person
                                      ? `${person.name} · ${person.fingerprintCode}`
                                      : 'Onbekende bron'}{' '}
                                    · {stamp.smudgeLevel}% vaag
                                  </div>
                                </div>
                                <FingerprintGrid matrix={stamp.matrix} cellSize={3} />
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                {filteredFpPersons.length === 0 ? (
                  <p className="text-xs text-slate-500 py-8 text-center">
                    Geen personen gevonden voor deze zoekopdracht.
                  </p>
                ) : (
                  filteredFpPersons.map((person) => {
                    const linked = stampsByPersonId.get(person.id) ?? [];
                    return (
                      <button
                        key={person.id}
                        type="button"
                        onClick={() => {
                          setSelectedPersonId(person.id);
                          setSelectedFpEvidenceStampId(null);
                        }}
                        className={`w-full flex items-center justify-between gap-3 p-2.5 rounded-lg border text-left transition-colors ${
                          selectedPerson?.id === person.id
                            ? 'border-emerald-500 bg-emerald-500/10'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090D12] hover:border-slate-400'
                        }`}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {person.name}
                            </span>
                            {person.status === 'verdachte' && (
                              <span className="text-[10px] font-mono text-rose-500 shrink-0">
                                Verdachte
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                            {person.fingerprintCode} · {person.fingerprintPattern}
                          </div>
                          {linked.length > 0 && (
                            <div className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 truncate">
                              Op {linked.map((l) => l.evidenceCode).join(', ')}
                            </div>
                          )}
                        </div>
                        <FingerprintGrid matrix={person.fingerprint} cellSize={3} />
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-8 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F151D] space-y-5">
            {selectedFpEvidenceContext && (
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg border border-emerald-500/30 bg-emerald-500/5">
                <div className="flex items-center gap-3">
                  <FingerprintGrid
                    matrix={selectedFpEvidenceContext.stamp.matrix}
                    cellSize={4}
                  />
                  <div>
                    <div className="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                      {selectedFpEvidenceContext.stamp.label} op{' '}
                      {selectedFpEvidenceContext.evidence.code} —{' '}
                      {selectedFpEvidenceContext.evidence.title}
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      Vervaging: {selectedFpEvidenceContext.stamp.smudgeLevel}%. Hieronder
                      bewerk je de originele afdruk van de gekoppelde persoon.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedEvidenceId(selectedFpEvidenceContext.evidence.id);
                    setSelectedStampId(selectedFpEvidenceContext.stamp.id);
                    onChangeTab('bewijsstukken');
                  }}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10"
                >
                  Open in Bewijsstukken
                </button>
              </div>
            )}

            {!selectedPerson ? (
              <div className="py-12 text-center text-sm text-slate-500">
                Voeg eerst een persoon toe bij het tabblad Personen.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                <div className="md:col-span-7 flex flex-col items-center p-4 rounded-xl bg-slate-50 dark:bg-[#090D12] border border-slate-200 dark:border-slate-800">
                  <div className="w-full flex items-center justify-between mb-3">
                    <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400">
                      {selectedPerson.name} · {selectedPerson.fingerprintCode}
                    </span>
                    <span className="text-xs font-mono text-slate-500">
                      {FP_COLS}×{FP_ROWS} px
                    </span>
                  </div>

                  <FingerprintGrid
                    matrix={selectedPerson.fingerprint}
                    editable
                    brushMode={brushMode}
                    showCoordinates
                    cellSize={20}
                    onChange={(next) =>
                      updatePerson(selectedPerson.id, { fingerprint: next })
                    }
                  />
                </div>

                <div className="md:col-span-5 space-y-5">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                      Tekengereedschap
                    </h3>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => setBrushMode('ridge')}
                        className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                          brushMode === 'ridge'
                            ? 'bg-emerald-600 text-white border-emerald-500'
                            : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Lijn</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setBrushMode('faint')}
                        className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                          brushMode === 'faint'
                            ? 'bg-emerald-600 text-white border-emerald-500'
                            : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Vaag</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setBrushMode('erase')}
                        className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                          brushMode === 'erase'
                            ? 'bg-rose-600 text-white border-rose-500'
                            : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Eraser className="w-3.5 h-3.5" />
                        <span>Gum</span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Vingerafdrukcode
                      </label>
                      <input
                        type="text"
                        value={selectedPerson.fingerprintCode}
                        onChange={(e) =>
                          updatePerson(selectedPerson.id, {
                            fingerprintCode: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Patroonclassificatie
                      </label>
                      <select
                        value={selectedPerson.fingerprintPattern}
                        onChange={(e) =>
                          updatePerson(selectedPerson.id, {
                            fingerprintPattern: e.target.value as FingerprintPattern,
                          })
                        }
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                      >
                        <option value="Kring">Kring (Whorl)</option>
                        <option value="Lus">Lus (Loop)</option>
                        <option value="Boog">Boog (Arch)</option>
                        <option value="Samengesteld">Samengesteld</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                      Patroon genereren of aanpassen
                    </h3>
                    <div className="grid grid-cols-2 gap-2">
                      {(['Kring', 'Lus', 'Boog', 'Samengesteld'] as FingerprintPattern[]).map(
                        (pat) => (
                          <button
                            key={pat}
                            type="button"
                            onClick={() => {
                              const nextSeed = fpSeed + 5;
                              setFpSeed(nextSeed);
                              updatePerson(selectedPerson.id, {
                                fingerprintPattern: pat,
                                fingerprint: generateFingerprintPreset(pat, nextSeed),
                              });
                            }}
                            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:border-emerald-500 bg-slate-50 dark:bg-[#090D12] transition-colors"
                          >
                            Genereer {pat}
                          </button>
                        )
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 mt-2">
                      <button
                        type="button"
                        onClick={() =>
                          updatePerson(selectedPerson.id, {
                            fingerprint: mirrorFingerprint(selectedPerson.fingerprint),
                          })
                        }
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <FlipHorizontal2 className="w-3.5 h-3.5" />
                        <span>Spiegelen</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updatePerson(selectedPerson.id, {
                            fingerprint: createEmptyMatrix(),
                          })
                        }
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Leegmaken</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: BEWIJSSTUKKEN & VINGERAFDRUKKEN PLAATSEN */}
      {activeTab === 'bewijsstukken' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Evidence List */}
          <div className="lg:col-span-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F151D] space-y-3">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Bewijsstukken ({activeCase.evidence.length})
              </h2>
              <button
                type="button"
                onClick={addEvidence}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Toevoegen</span>
              </button>
            </div>

            {activeCase.evidence.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                Nog geen bewijsstukken toegevoegd.
              </p>
            ) : (
              <div className="space-y-2">
                {activeCase.evidence.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => {
                      setSelectedEvidenceId(ev.id);
                      setSelectedStampId(ev.stamps[0]?.id ?? '');
                    }}
                    className={`w-full p-3 rounded-lg border text-left transition-colors ${
                      selectedEvidence?.id === ev.id
                        ? 'border-emerald-500 bg-emerald-500/10'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090D12] hover:border-slate-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-emerald-600 dark:text-emerald-400">
                        {ev.code}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {ev.stamps.length} afdruk(ken)
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
                      {ev.title}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Evidence + Stamp Studio */}
          <div className="lg:col-span-8 space-y-6">
            {!selectedEvidence ? (
              <div className="p-12 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F151D] text-center text-sm text-slate-500">
                Selecteer een bewijsstuk of maak een nieuw bewijsstuk aan.
              </div>
            ) : (
              <>
                <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F151D] space-y-4">
                  <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                    <div>
                      <span className="font-mono text-xs text-emerald-600 dark:text-emerald-400">
                        {selectedEvidence.code}
                      </span>
                      <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                        {selectedEvidence.title}
                      </h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          updateEvidence(selectedEvidence.id, {
                            visibleToPlayers: !selectedEvidence.visibleToPlayers,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
                      >
                        {selectedEvidence.visibleToPlayers ? (
                          <>
                            <Eye className="w-3.5 h-3.5 text-emerald-500" />
                            <span>Zichtbaar</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3.5 h-3.5 text-amber-500" />
                            <span>Verborgen</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteEvidence(selectedEvidence.id)}
                        aria-label="Verwijder bewijsstuk"
                        className="p-2 rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Bewijscode
                      </label>
                      <input
                        type="text"
                        value={selectedEvidence.code}
                        onChange={(e) =>
                          updateEvidence(selectedEvidence.id, { code: e.target.value })
                        }
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Titel bewijsstuk
                      </label>
                      <input
                        type="text"
                        value={selectedEvidence.title}
                        onChange={(e) =>
                          updateEvidence(selectedEvidence.id, { title: e.target.value })
                        }
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Categorie
                      </label>
                      <select
                        value={selectedEvidence.category}
                        onChange={(e) =>
                          updateEvidence(selectedEvidence.id, {
                            category: e.target.value as EvidenceCategory,
                          })
                        }
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                      >
                        <option value="voorwerp">Voorwerp</option>
                        <option value="document">Document / Brief</option>
                        <option value="digitaal">Digitaal Spoor</option>
                        <option value="biologisch">Biologisch / Chemisch</option>
                        <option value="spoor">Dactyloscopisch Spoor</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Locatie op kaart
                      </label>
                      <select
                        value={selectedEvidence.locationId}
                        onChange={(e) =>
                          updateEvidence(selectedEvidence.id, {
                            locationId: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                      >
                        <option value="">Geen kaartkoppeling</option>
                        {activeCase.locations.map((loc) => (
                          <option key={loc.id} value={loc.id}>
                            {loc.code} — {loc.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Vindplaats omschrijving
                      </label>
                      <input
                        type="text"
                        value={selectedEvidence.foundAtLabel}
                        onChange={(e) =>
                          updateEvidence(selectedEvidence.id, {
                            foundAtLabel: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Omschrijving
                      </label>
                      <textarea
                        rows={3}
                        value={selectedEvidence.description}
                        onChange={(e) =>
                          updateEvidence(selectedEvidence.id, {
                            description: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Forensisch rapport
                      </label>
                      <textarea
                        rows={3}
                        value={selectedEvidence.forensicReport}
                        onChange={(e) =>
                          updateEvidence(selectedEvidence.id, {
                            forensicReport: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Afbeelding bij bewijsstuk uploaden</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleImageUpload(e, (url) =>
                            updateEvidence(selectedEvidence.id, { imageUrl: url })
                          )
                        }
                      />
                    </label>
                    {selectedEvidence.imageUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          updateEvidence(selectedEvidence.id, { imageUrl: '' })
                        }
                        className="text-xs text-rose-600 dark:text-rose-400 hover:underline"
                      >
                        Afbeelding verwijderen
                      </button>
                    )}
                  </div>
                </div>

                {/* Fingerprint Stamping on Evidence Surface */}
                <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F151D] space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                        Vingerafdrukken op dit bewijsstuk plaatsen
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Stempel een vervaagde afdruk van één persoon of laat een afdruk genereren
                        met een exact gekozen overeenkomstpercentage per persoon.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={activeCase.persons.length === 0}
                      onClick={openMatchGeneratorModal}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white transition-colors shrink-0"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>Overeenkomende afdruk genereren</span>
                    </button>
                  </div>

                  {/* Add Stamp Bar */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-4 rounded-lg bg-slate-50 dark:bg-[#090D12] border border-slate-200 dark:border-slate-800 items-end">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Bronpersoon
                      </label>
                      <select
                        value={stampSourcePersonId}
                        onChange={(e) => setStampSourcePersonId(e.target.value)}
                        className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F151D]"
                      >
                        {activeCase.persons.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.fingerprintCode})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Uitsnede
                      </label>
                      <select
                        value={stampCrop}
                        onChange={(e) =>
                          setStampCrop(
                            e.target.value as 'full' | 'left' | 'right' | 'top' | 'bottom'
                          )
                        }
                        className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F151D]"
                      >
                        <option value="full">Volledige afdruk</option>
                        <option value="left">Linkerhelft</option>
                        <option value="right">Rechterhelft</option>
                        <option value="top">Bovenkant</option>
                        <option value="bottom">Onderkant</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Vervaging ({stampSmudge}%)
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={65}
                        value={stampSmudge}
                        onChange={(e) => setStampSmudge(Number(e.target.value))}
                        className="w-full accent-emerald-600"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={addStampToEvidence}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
                    >
                      <Stamp className="w-3.5 h-3.5" />
                      <span>Spoor plaatsen</span>
                    </button>
                  </div>

                  {/* Interactive Visual Evidence Surface + Stamp Editor */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                    <div className="md:col-span-6 space-y-2">
                      <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
                        Bewijs-oppervlak (klik om actief spoor te verplaatsen)
                      </div>
                      <div
                        onClick={(e) => {
                          if (!selectedStamp) return;
                          const rect = e.currentTarget.getBoundingClientRect();
                          const xPct = Math.round(
                            Math.max(10, Math.min(90, ((e.clientX - rect.left) / rect.width) * 100))
                          );
                          const yPct = Math.round(
                            Math.max(12, Math.min(88, ((e.clientY - rect.top) / rect.height) * 100))
                          );
                          updateStamp(selectedStamp.id, { x: xPct, y: yPct });
                        }}
                        className="relative h-64 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-[#090D12] overflow-hidden cursor-crosshair forensic-grid-bg"
                      >
                        {selectedEvidence.imageUrl ? (
                          <img
                            src={resolveAssetUrl(selectedEvidence.imageUrl)}
                            alt={selectedEvidence.title}
                            referrerPolicy="no-referrer"
                            className="absolute inset-0 w-full h-full object-cover opacity-55 pointer-events-none"
                          />
                        ) : (
                          <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-400 dark:text-slate-600 pointer-events-none">
                            {selectedEvidence.category === 'document' ? (
                              <FileText className="w-12 h-12 mb-1 opacity-40" />
                            ) : (
                              <Package className="w-12 h-12 mb-1 opacity-40" />
                            )}
                            <span className="font-mono text-xs">{selectedEvidence.code}</span>
                          </div>
                        )}

                        {selectedEvidence.stamps.map((stamp) => {
                          const isCurrent = selectedStamp?.id === stamp.id;
                          return (
                            <button
                              key={stamp.id}
                              type="button"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                setSelectedStampId(stamp.id);
                              }}
                              style={{
                                left: `${stamp.x}%`,
                                top: `${stamp.y}%`,
                                transform: `translate(-50%, -50%) rotate(${stamp.rotation}deg)`,
                              }}
                              className={`absolute p-1 rounded border transition-all ${
                                isCurrent
                                  ? 'border-emerald-400 bg-emerald-500/20 ring-2 ring-emerald-400/50 z-10'
                                  : 'border-slate-400/60 bg-black/25 hover:border-emerald-400'
                              }`}
                            >
                              <FingerprintGrid matrix={stamp.matrix} cellSize={3} />
                              <span className="block text-[9px] font-mono text-white bg-black/70 px-1 rounded mt-0.5 whitespace-nowrap">
                                {stamp.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="md:col-span-6 space-y-4">
                      {!selectedStamp ? (
                        <div className="py-12 text-center text-xs text-slate-500 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
                          Plaats hierboven een vingerafdrukspoor op dit bewijsstuk.
                        </div>
                      ) : (
                        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090D12] space-y-4">
                          <div className="flex items-center justify-between gap-2">
                            <input
                              type="text"
                              value={selectedStamp.label}
                              onChange={(e) =>
                                updateStamp(selectedStamp.id, { label: e.target.value })
                              }
                              className="px-2.5 py-1 text-xs font-mono font-semibold rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F151D]"
                            />
                            <button
                              type="button"
                              onClick={() => deleteStamp(selectedStamp.id)}
                              className="p-1.5 text-rose-500 hover:bg-rose-500/10 rounded"
                              aria-label="Verwijder spoor"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 mb-1">
                              Rotatie op bewijsstuk ({selectedStamp.rotation}°)
                            </label>
                            <input
                              type="range"
                              min={-45}
                              max={45}
                              value={selectedStamp.rotation}
                              onChange={(e) =>
                                updateStamp(selectedStamp.id, {
                                  rotation: Number(e.target.value),
                                })
                              }
                              className="w-full accent-emerald-600"
                            />
                          </div>

                          <div className="flex flex-col items-center">
                            <span className="text-[11px] text-slate-500 mb-2">
                              Pixels van dit geplaatste spoor handmatig verfijnen:
                            </span>
                            <FingerprintGrid
                              matrix={cloneMatrix(selectedStamp.matrix)}
                              editable
                              brushMode="ridge"
                              cellSize={11}
                              onChange={(next) =>
                                updateStamp(selectedStamp.id, { matrix: next })
                              }
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {showImportPersonsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 overflow-y-auto">
          <div className="w-full max-w-4xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F151D] p-6 space-y-5 shadow-2xl my-auto">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Personen importeren (Tab-gescheiden)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Plak regels vanuit Excel, Google Sheets of een tekstbestand. Gebruik{' '}
                  <code className="font-mono text-emerald-600 dark:text-emerald-400">Tab</code>{' '}
                  tussen kolommen en{' '}
                  <code className="font-mono text-emerald-600 dark:text-emerald-400">Enter</code>{' '}
                  voor elke nieuwe persoon.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowImportPersonsModal(false)}
                aria-label="Sluit importvenster"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090D12] text-xs space-y-1.5">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                Volgorde per regel:
              </div>
              <div className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300 break-words">
                Volledige naam [Tab] Bijnaam (mag leeg blijven) [Tab] Beroep (met werkgebouwcode tussen haakjes, bijv. Bakker (W-1)) [Tab] Leeftijd [Tab] Kaartlocatiecode (bijv. H-1, H-2, H-15) [Tab] Openbare achtergrond [Tab] Politie-aantekeningen
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Huis-codes: <code className="font-mono">H-1</code>, <code className="font-mono">H-2</code>, enz. (ook los nummer zoals <code className="font-mono">12</code> wordt herkend als <code className="font-mono">H-12</code>). Zet de werkgebouwcode naast het beroep tussen haakjes (bijv. <code className="font-mono">Bakker (W-1)</code>): de haakjes worden automatisch weggehaald en werknemer + gebouw worden aan elkaar gekoppeld. Beschikbare codes op deze kaart:{' '}
                {(activeCase.locations ?? []).length > 0
                  ? (activeCase.locations ?? []).map((l) => l.code).join(', ')
                  : 'nog geen locaties op kaart'}
              </div>
            </div>

            {/* Ready-to-use AI Prompt Helper */}
            <div className="p-3.5 rounded-lg border border-sky-500/30 bg-sky-500/5 text-xs space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-sky-500 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      AI Export-prompt (foutloos laten genereren)
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Kopieer deze prompt voor ChatGPT, Claude of Gemini zodat de AI direct het juiste 7-koloms Tab-formaat met werkcodes tussen haakjes teruggeeft.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowImportAiPrompt((prev) => !prev)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F151D] hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {showImportAiPrompt ? (
                      <>
                        <ChevronUp className="w-3.5 h-3.5" />
                        <span>Verberg prompt</span>
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-3.5 h-3.5" />
                        <span>Bekijk prompt</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyImportAiPrompt}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded-md bg-sky-600 hover:bg-sky-500 text-white transition-colors"
                  >
                    {copiedAiPrompt ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Gekopieerd!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>AI-prompt kopiëren</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {showImportAiPrompt && (
                <textarea
                  readOnly
                  rows={9}
                  value={personImportAiPrompt}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label="AI export prompt tekst"
                  className="w-full px-3 py-2 text-[11px] font-mono rounded-lg border border-sky-500/30 bg-white dark:bg-[#090D12] text-slate-800 dark:text-slate-200 focus:outline-none"
                />
              )}
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="person-import-textarea"
                  className="text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Importgegevens ({parsedImportRows.length} herkend)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setImportPersonsText(
                        [
                          'Jan de Vries\t\tBakker (W-1)\t42\tH-1\tBakker op de hoek van het plein.\tGezien rond 22:00 bij de haven.',
                          'Sanne Bakker\tDe Vos\tBibliothecaresse (LOC-02)\t29\tH-2\tBuurvrouw naast de bakkerij.\tHoorde voetstappen in de steeg.',
                        ].join('\n')
                      )
                    }
                    className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Voorbeeld invullen
                  </button>
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                    <Upload className="w-3 h-3" />
                    <span>Bestand laden (.txt / .tsv)</span>
                    <input
                      type="file"
                      accept=".txt,.tsv,text/plain,text/tab-separated-values"
                      className="sr-only"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        const text = await file.text();
                        setImportPersonsText(text);
                      }}
                    />
                  </label>
                </div>
              </div>

              <textarea
                id="person-import-textarea"
                rows={7}
                value={importPersonsText}
                onChange={(e) => setImportPersonsText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Tab') {
                    e.preventDefault();
                    const el = e.currentTarget;
                    const start = el.selectionStart;
                    const end = el.selectionEnd;
                    const nextVal =
                      importPersonsText.slice(0, start) +
                      '\t' +
                      importPersonsText.slice(end);
                    setImportPersonsText(nextVal);
                    requestAnimationFrame(() => {
                      el.selectionStart = el.selectionEnd = start + 1;
                    });
                  }
                }}
                placeholder={'Jan de Vries\t\tBakker (W-1)\t42\tH-1\tOpenbare achtergrond voor spelers\tPolitie-aantekeningen voor spelers'}
                className="w-full px-3 py-2.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {parsedImportRows.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Voorbeeld van te importeren personen ({parsedImportRows.length})
                </div>
                <div className="max-h-52 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-[11px] border-collapse">
                    <thead className="bg-slate-100 dark:bg-[#090D12] text-slate-600 dark:text-slate-400 sticky top-0">
                      <tr>
                        <th className="px-2.5 py-2 font-semibold">Naam</th>
                        <th className="px-2.5 py-2 font-semibold">Bijnaam</th>
                        <th className="px-2.5 py-2 font-semibold">Beroep &amp; werkplek</th>
                        <th className="px-2.5 py-2 font-semibold">Leeftijd</th>
                        <th className="px-2.5 py-2 font-semibold">Woonlocatie</th>
                        <th className="px-2.5 py-2 font-semibold">Achtergrond</th>
                        <th className="px-2.5 py-2 font-semibold">Politie-aantekeningen</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {parsedImportRows.map((row) => (
                        <tr key={`${row.lineNumber}-${row.name}`}>
                          <td className="px-2.5 py-2 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                            {row.name}
                          </td>
                          <td className="px-2.5 py-2 text-slate-500 dark:text-slate-400">
                            {row.alias || '—'}
                          </td>
                          <td className="px-2.5 py-2 text-slate-700 dark:text-slate-300">
                            <div>{row.occupation || 'Inwoner'}</div>
                            {row.matchedWorkLocation ? (
                              <div className="font-mono text-[10px] text-sky-600 dark:text-sky-400">
                                {row.matchedWorkLocation.code} — {row.matchedWorkLocation.name}
                              </div>
                            ) : row.normalizedWorkLocationCode ? (
                              <div className="font-mono text-[10px] text-amber-600 dark:text-amber-400">
                                {row.normalizedWorkLocationCode} (nog niet op kaart)
                              </div>
                            ) : null}
                          </td>
                          <td className="px-2.5 py-2 font-mono text-slate-700 dark:text-slate-300">
                            {row.age}
                          </td>
                          <td className="px-2.5 py-2 whitespace-nowrap">
                            {row.matchedLocation ? (
                              <span className="font-mono text-emerald-600 dark:text-emerald-400">
                                {row.matchedLocation.code} — {row.matchedLocation.name}
                              </span>
                            ) : row.normalizedLocationCode ? (
                              <span className="font-mono text-amber-600 dark:text-amber-400">
                                {row.normalizedLocationCode} (nog niet op kaart)
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-2.5 py-2 text-slate-600 dark:text-slate-300 max-w-[180px] truncate">
                            {row.publicBio || '—'}
                          </td>
                          <td className="px-2.5 py-2 text-slate-600 dark:text-slate-300 max-w-[180px] truncate">
                            {row.policeNotes || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={replaceExistingOnImport}
                  onChange={(e) => setReplaceExistingOnImport(e.target.checked)}
                  className="rounded border-slate-400 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Bestaande personen in dit dossier vervangen</span>
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowImportPersonsModal(false)}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Annuleren
                </button>
                <button
                  type="button"
                  disabled={parsedImportRows.length === 0}
                  onClick={handleImportPersons}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white transition-colors"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    {parsedImportRows.length}{' '}
                    {parsedImportRows.length === 1 ? 'persoon' : 'personen'} importeren
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {showMatchGeneratorModal && selectedEvidence && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 overflow-y-auto">
          <div className="w-full max-w-5xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F151D] p-6 space-y-5 shadow-2xl my-auto">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Fingerprint className="w-4 h-4 text-sky-500" />
                  <span>
                    Overeenkomende vingerafdruk genereren voor {selectedEvidence.code}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Selecteer één of meer personen en stel per persoon in hoeveel procent de afdruk
                  op dit voorwerp moet overeenkomen. De generator berekent direct een passend spoor.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowMatchGeneratorModal(false)}
                aria-label="Sluit afdrukgenerator"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left: Target person selection + desired % */}
              <div className="lg:col-span-7 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Spoornaam op dit voorwerp
                  </label>
                  <input
                    type="text"
                    value={matchStampLabel}
                    onChange={(e) => setMatchStampLabel(e.target.value)}
                    placeholder={`Spoor ${selectedEvidence.code}A`}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      Personen &amp; gewenste overeenkomst (%)
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {generatedMatchPreview.targetsCount} geselecteerd
                    </span>
                  </div>

                  <div className="max-h-80 overflow-y-auto pr-1 space-y-2">
                    {activeCase.persons.map((person) => {
                      const isSelected = Object.prototype.hasOwnProperty.call(
                        matchTargetMap,
                        person.id
                      );
                      const targetPct = matchTargetMap[person.id] ?? 80;

                      return (
                        <div
                          key={person.id}
                          className={`p-3 rounded-lg border transition-colors ${
                            isSelected
                              ? 'border-sky-500/50 bg-sky-500/5'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#090D12]'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-2.5 cursor-pointer min-w-0">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  setMatchTargetMap((prev) => {
                                    const next = { ...prev };
                                    if (checked) {
                                      next[person.id] = prev[person.id] ?? 80;
                                    } else {
                                      delete next[person.id];
                                    }
                                    return next;
                                  });
                                }}
                                className="rounded border-slate-400 text-sky-600 focus:ring-sky-500"
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                  {person.name}
                                </div>
                                <div className="text-[10px] font-mono text-slate-500">
                                  {person.fingerprintCode} · {person.fingerprintPattern}
                                </div>
                              </div>
                            </label>

                            {isSelected && (
                              <div className="flex items-center gap-2">
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  value={targetPct}
                                  onChange={(e) => {
                                    const raw = Number(e.target.value);
                                    const clamped = Number.isFinite(raw)
                                      ? Math.max(0, Math.min(100, Math.round(raw)))
                                      : 0;
                                    setMatchTargetMap((prev) => ({
                                      ...prev,
                                      [person.id]: clamped,
                                    }));
                                  }}
                                  aria-label={`Gewenste overeenkomst voor ${person.name}`}
                                  className="w-16 px-2 py-1 text-xs font-mono text-right rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F151D]"
                                />
                                <span className="text-xs font-mono text-slate-500">%</span>
                              </div>
                            )}
                          </div>

                          {isSelected && (
                            <div className="mt-2.5 space-y-1.5">
                              <input
                                type="range"
                                min={0}
                                max={100}
                                value={targetPct}
                                onChange={(e) =>
                                  setMatchTargetMap((prev) => ({
                                    ...prev,
                                    [person.id]: Number(e.target.value),
                                  }))
                                }
                                className="w-full accent-sky-600"
                              />
                              <div className="flex flex-wrap gap-1.5">
                                {[25, 50, 75, 85, 95, 100].map((preset) => (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() =>
                                      setMatchTargetMap((prev) => ({
                                        ...prev,
                                        [person.id]: preset,
                                      }))
                                    }
                                    className={`px-2 py-0.5 text-[10px] font-mono rounded border transition-colors ${
                                      targetPct === preset
                                        ? 'border-sky-500 bg-sky-500/20 text-sky-700 dark:text-sky-300'
                                        : 'border-slate-300 dark:border-slate-700 text-slate-500 hover:bg-slate-200/50 dark:hover:bg-slate-800'
                                    }`}
                                  >
                                    {preset}%
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right: Live Preview & Exact Comparison Verification */}
              <div className="lg:col-span-5 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090D12] space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Voorbeeld gegenereerd spoor
                  </span>
                  <button
                    type="button"
                    disabled={generatedMatchPreview.targetsCount === 0}
                    onClick={() => setMatchSeed((s) => s + 1)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F151D] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Nieuwe variatie</span>
                  </button>
                </div>

                <div className="flex justify-center py-2">
                  <FingerprintGrid
                    matrix={generatedMatchPreview.matrix}
                    cellSize={10}
                  />
                </div>

                {generatedMatchPreview.targetsCount === 0 ? (
                  <div className="p-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
                    Vink links minstens één persoon aan om een spoor te genereren.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {generatedMatchPreview.maxDeviation > 4 && (
                      <div className="p-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-[11px] text-amber-800 dark:text-amber-200 leading-relaxed">
                        De gekozen vingerafdrukken hebben onderling weinig overlap om alle
                        doelpercentages tegelijk precies te halen; het best mogelijke gemiddelde
                        is berekend.
                      </div>
                    )}

                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Resultaat in labvergelijker
                    </div>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {generatedMatchPreview.allScores.map(
                        ({ person, isSelected, targetPercent, actualPercent }) => {
                          const diff =
                            targetPercent !== null
                              ? Math.abs(actualPercent - targetPercent)
                              : 0;
                          return (
                            <div
                              key={person.id}
                              className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border text-xs ${
                                isSelected
                                  ? 'border-sky-500/40 bg-white dark:bg-[#0F151D]'
                                  : 'border-slate-200/70 dark:border-slate-800/80 bg-transparent opacity-80'
                              }`}
                            >
                              <span className="truncate text-slate-700 dark:text-slate-300">
                                {person.name}
                              </span>
                              <div className="flex items-center gap-2 font-mono shrink-0">
                                {isSelected && targetPercent !== null && (
                                  <span className="text-[10px] text-slate-400">
                                    doel {targetPercent}%
                                  </span>
                                )}
                                <span
                                  className={`font-bold ${
                                    isSelected
                                      ? diff <= 3
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : 'text-amber-600 dark:text-amber-400'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {actualPercent}%
                                </span>
                              </div>
                            </div>
                          );
                        }
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowMatchGeneratorModal(false)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Annuleren
              </button>
              {selectedStamp && (
                <button
                  type="button"
                  disabled={generatedMatchPreview.targetsCount === 0}
                  onClick={replaceSelectedStampWithMatch}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-sky-500/50 bg-sky-500/10 hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 disabled:opacity-50"
                >
                  Vervang spoor ({selectedStamp.label})
                </button>
              )}
              <button
                type="button"
                disabled={generatedMatchPreview.targetsCount === 0}
                onClick={applyGeneratedMatchAsNewStamp}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white transition-colors"
              >
                <Stamp className="w-3.5 h-3.5" />
                <span>Afdruk genereren &amp; op voorwerp plaatsen</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {showSubmitProposalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F151D] p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Send className="w-4 h-4 text-sky-500" />
                  <span>Wijzigingsvoorstel indienen</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Jouw wijzigingen aan <strong>{activeCase.code} — {activeCase.title}</strong> worden
                  klaargezet voor beheerder teisco181@gmail.com.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSubmitProposalModal(false)}
                aria-label="Sluit voorstelvenster"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label
                htmlFor="proposal-summary-input"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                Korte omschrijving van wat je hebt aangepast
              </label>
              <textarea
                id="proposal-summary-input"
                rows={3}
                value={proposalSummaryInput}
                onChange={(e) => setProposalSummaryInput(e.target.value)}
                placeholder="Bijv.: 3 verdachten toegevoegd en vingerafdrukspoor op kluisje ingesteld."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D12]"
              />
            </div>

            {proposalSubmitError && (
              <div className="p-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
                {proposalSubmitError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowSubmitProposalModal(false)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Annuleren
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={async () => {
                  setProposalSubmitError(null);
                  try {
                    await onSubmitProposal(proposalSummaryInput);
                    setShowSubmitProposalModal(false);
                  } catch (err) {
                    setProposalSubmitError(
                      err instanceof Error
                        ? err.message
                        : 'Indienen van voorstel mislukt.'
                    );
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Versturen...' : 'Indienen ter goedkeuring'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
