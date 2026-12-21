import React, { useState, useRef, useEffect } from 'react';
import { Project, NavSection, MediaSourceType } from '../types';
import { ProjectMediaPlayer, extractInstagramId, extractYouTubeId, extractVimeoId, parseMediaUrl } from './ProjectMediaPlayer';
import { 
  uploadMediaToCloud,
  compressImageToDataUrl,
  validateVideoFile, 
  validatePhotoFile, 
  formatFileSize,
  checkFirestoreHealth
} from '../services/mediaStorageService';
import {
  FolderGit2,
  Plus,
  Edit3,
  Trash2,
  Image as ImageIcon,
  Film,
  Video,
  Instagram,
  Youtube,
  Upload,
  ExternalLink,
  Github,
  Check,
  CheckCircle2,
  Gem,
  Save,
  X,
  Search,
  Layers,
  Star,
  Activity,
  ShieldCheck,
  Terminal,
  Play,
  Loader2,
  AlertCircle,
  FileVideo,
  FileImage,
  Info,
  Database,
  Link2,
  Globe,
  ChevronDown
} from 'lucide-react';
import {
  DEFAULT_PROJECT_CATEGORIES,
  loadSavedProjectCategories,
  subscribeProjectCategories,
  saveProjectCategories,
  mergeCategoriesWithProjects
} from '../data/projectCategories';

interface AdminProjectsManagerProps {
  projects: Project[];
  onUpdateProject: (project: Project) => void;
  onCreateProject: (project: Project) => void;
  onDeleteProject: (id: string) => void;
  onClearAllProjects?: () => void;
  onNavigate: (section: NavSection) => void;
}

export const AdminProjectsManager: React.FC<AdminProjectsManagerProps> = ({
  projects,
  onUpdateProject,
  onCreateProject,
  onDeleteProject,
  onClearAllProjects,
  onNavigate
}) => {
  const [filterCategory, setFilterCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  
  // Modal state for editing or creating
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState<boolean>(false);

  // Form State
  const [formId, setFormId] = useState<string>('');
  const [formTitle, setFormTitle] = useState<string>('');
  const [formSubtitle, setFormSubtitle] = useState<string>('');
  const [formCategory, setFormCategory] = useState<Project['category']>('');
  const [formStatus, setFormStatus] = useState<Project['status']>('Production');
  const [formYear, setFormYear] = useState<string>('2026');
  const [formFeatured, setFormFeatured] = useState<boolean>(true);
  const [formDescription, setFormDescription] = useState<string>('');
  const [formFullOverview, setFormFullOverview] = useState<string>('');
  const [formDemoUrl, setFormDemoUrl] = useState<string>('');
  const [formGithubUrl, setFormGithubUrl] = useState<string>('');
  const [formTechStack, setFormTechStack] = useState<string>('');
  
  // Media State
  const [formImageUrl, setFormImageUrl] = useState<string>('');
  const [formVideoUrl, setFormVideoUrl] = useState<string>('');
  const [mediaTab, setMediaTab] = useState<'photo' | 'video' | 'url'>('photo');
  const [mediaUploadError, setMediaUploadError] = useState<string | null>(null);
  const [isUploadingMedia, setIsUploadingMedia] = useState<boolean>(false);
  const [uploadStatusText, setUploadStatusText] = useState<string>('');

  // Extended Media & Cloud Metadata
  const [formMediaSource, setFormMediaSource] = useState<MediaSourceType | undefined>(undefined);
  const [formStoragePath, setFormStoragePath] = useState<string | undefined>(undefined);
  const [formMimeType, setFormMimeType] = useState<string | undefined>(undefined);
  const [formFileSizeBytes, setFormFileSizeBytes] = useState<number | undefined>(undefined);
  const [formFileName, setFormFileName] = useState<string | undefined>(undefined);

  // Real-time Upload Progress State
  const [selectedFileName, setSelectedFileName] = useState<string>('');
  const [selectedFileSize, setSelectedFileSize] = useState<string>('');
  const [uploadPercent, setUploadPercent] = useState<number>(0);
  const [uploadTransferred, setUploadTransferred] = useState<string>('');
  const [uploadTotal, setUploadTotal] = useState<string>('');
  const [uploadState, setUploadState] = useState<'idle' | 'running' | 'success' | 'error'>('idle');
  const cancelUploadRef = useRef<(() => void) | null>(null);
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const pendingVideoFileRef = useRef<File | null>(null);
  const pendingImageFileRef = useRef<File | null>(null);
  const activeUploadPromiseRef = useRef<Promise<any> | null>(null);

  // Cloud Diagnostics State
  const [cloudHealth, setCloudHealth] = useState<{ online: boolean; message: string } | null>(null);
  const [showCloudHelpModal, setShowCloudHelpModal] = useState<boolean>(false);
  const [syncWarning, setSyncWarning] = useState<string | null>(null);

  // Check Firestore health on mount & listen for Supabase cloud sync failures
  useEffect(() => {
    checkFirestoreHealth().then(setCloudHealth).catch(() => {});
    const onSyncWarn = (e: Event) => {
      const detail = (e as CustomEvent<string | null>).detail;
      setSyncWarning(detail || null);
    };
    window.addEventListener('tba_projects_sync_warning', onSyncWarn);
    return () => window.removeEventListener('tba_projects_sync_warning', onSyncWarn);
  }, []);

  // Highlights & Metrics
  const [formHighlights, setFormHighlights] = useState<string[]>([]);
  const [newHighlightText, setNewHighlightText] = useState<string>('');
  const [formMetrics, setFormMetrics] = useState<{ label: string; value: string }[]>([]);

  // Toast feedback state
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // File input refs for direct uploads
  const imageFileInputRef = useRef<HTMLInputElement | null>(null);
  const videoFileInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 4500);
  };

  // Dynamic Project Categories State (synced with Admin filter & public Projects page)
  const [projectCategories, setProjectCategories] = useState<string[]>(() => loadSavedProjectCategories());
  const [categoryMenuOpen, setCategoryMenuOpen] = useState<boolean>(false);
  const [isAddingCategory, setIsAddingCategory] = useState<boolean>(false);
  const [newCategoryName, setNewCategoryName] = useState<string>('');
  const [categoryActionError, setCategoryActionError] = useState<string | null>(null);
  const [isSavingCategories, setIsSavingCategories] = useState<boolean>(false);
  const categoryDropdownRef = useRef<HTMLDivElement | null>(null);
  const newCategoryInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return subscribeProjectCategories((list) => {
      setProjectCategories(list);
    });
  }, []);

  useEffect(() => {
    if (!categoryMenuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        categoryDropdownRef.current &&
        !categoryDropdownRef.current.contains(event.target as Node)
      ) {
        setCategoryMenuOpen(false);
        setIsAddingCategory(false);
        setNewCategoryName('');
        setCategoryActionError(null);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [categoryMenuOpen]);

  useEffect(() => {
    if (isAddingCategory) {
      setTimeout(() => newCategoryInputRef.current?.focus(), 20);
    }
  }, [isAddingCategory]);

  const filterableCategories = mergeCategoriesWithProjects(projectCategories, projects);

  useEffect(() => {
    if (filterCategory !== 'All' && !filterableCategories.includes(filterCategory)) {
      setFilterCategory('All');
    }
  }, [filterableCategories, filterCategory]);

  const categories: string[] = ['All', ...filterableCategories];

  const handleAddCategory = async () => {
    const trimmed = newCategoryName.replace(/\s+/g, ' ').trim();
    if (!trimmed) {
      setCategoryActionError('Please enter a category name.');
      return;
    }
    if (trimmed.length > 60) {
      setCategoryActionError('Category name must be 60 characters or fewer.');
      return;
    }
    if (trimmed.toLowerCase() === 'all') {
      setCategoryActionError('"All" is reserved.');
      return;
    }
    if (projectCategories.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      setCategoryActionError('This category already exists.');
      return;
    }

    const updated = [...projectCategories, trimmed];
    setCategoryActionError(null);
    setIsSavingCategories(true);
    setProjectCategories(updated);
    setFormCategory(trimmed);
    setNewCategoryName('');
    setIsAddingCategory(false);

    const result = await saveProjectCategories(updated);
    setIsSavingCategories(false);
    setProjectCategories(result.categories);
    if (result.ok) {
      showToast(`Category "${trimmed}" added and synced to Projects page.`);
    } else {
      showToast(result.error || `Category "${trimmed}" added locally (cloud sync failed).`);
    }
  };

  const handleDeleteCategory = async (catToDelete: string) => {
    const updated = projectCategories.filter((c) => c !== catToDelete);

    setCategoryActionError(null);
    setIsSavingCategories(true);
    setProjectCategories(updated);
    if (formCategory === catToDelete) {
      setFormCategory(updated[0] || '');
    }
    if (filterCategory === catToDelete) {
      setFilterCategory('All');
    }

    const result = await saveProjectCategories(updated, [catToDelete]);
    setIsSavingCategories(false);
    setProjectCategories(result.categories);
    if (result.ok) {
      showToast(`Category "${catToDelete}" deleted.`);
    } else {
      showToast(result.error || `Category "${catToDelete}" deleted locally (cloud sync failed).`);
    }
  };

  const filteredProjects = projects.filter((project) => {
    const matchesCategory = filterCategory === 'All' || project.category === filterCategory;
    const matchesSearch =
      project.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      project.subtitle.toLowerCase().includes(searchQuery.toLowerCase()) ||
      project.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      project.techStack.some((t) => t.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesCategory && matchesSearch;
  });

  const resetFormState = () => {
    setFormId(`proj-${Date.now()}`);
    setFormTitle('');
    setFormSubtitle('');
    setFormCategory(projectCategories[0] || '');
    setFormStatus('Production');
    setCategoryMenuOpen(false);
    setIsAddingCategory(false);
    setNewCategoryName('');
    setCategoryActionError(null);
    setFormYear('2026');
    setFormFeatured(true);
    setFormDescription('');
    setFormFullOverview('');
    setFormDemoUrl('');
    setFormGithubUrl('');
    setFormTechStack('React 19, TypeScript, Node.js, Tailwind CSS');
    setFormImageUrl('');
    setFormVideoUrl('');
    setFormMediaSource(undefined);
    setFormStoragePath(undefined);
    setFormMimeType(undefined);
    setFormFileSizeBytes(undefined);
    setFormFileName(undefined);
    setSelectedFileName('');
    setSelectedFileSize('');
    setUploadPercent(0);
    setUploadTransferred('');
    setUploadTotal('');
    setUploadState('idle');
    setUploadStatusText('');
    setMediaUploadError(null);
    setIsPublishing(false);
    pendingVideoFileRef.current = null;
    pendingImageFileRef.current = null;
    activeUploadPromiseRef.current = null;
    setFormHighlights([
      'Enterprise-grade fault tolerance and automated failover mechanics',
      'Sub-50ms query latency backed by distributed caching layers',
      'Clean modular architecture with comprehensive test coverage'
    ]);
    setFormMetrics([
      { label: 'Uptime SLA', value: '99.99%' },
      { label: 'Response Time', value: '<35ms' },
      { label: 'Active Users', value: '10k+' }
    ]);
  };

  const openCreateModal = () => {
    setIsCreatingNew(true);
    setEditingProject(null);
    resetFormState();
    setIsModalOpen(true);
  };

  const openEditModal = (proj: Project) => {
    setIsCreatingNew(false);
    setEditingProject(proj);
    setFormId(proj.id);
    setFormTitle(proj.title);
    setFormSubtitle(proj.subtitle);
    setFormCategory(proj.category);
    setFormStatus(proj.status);
    setFormYear(proj.year);
    setFormFeatured(proj.featured);
    setFormDescription(proj.description);
    setFormFullOverview(proj.fullOverview);
    setFormDemoUrl(proj.demoUrl || '');
    setFormGithubUrl(proj.githubUrl || '');
    setFormTechStack(proj.techStack.join(', '));
    const hasSavedVideo = Boolean(proj.videoUrl && proj.videoUrl.trim().length > 0);
    setFormImageUrl(hasSavedVideo ? '' : (proj.imageUrl || ''));
    setFormVideoUrl(proj.videoUrl || '');
    setFormMediaSource(proj.mediaSource);
    setFormStoragePath(proj.storagePath);
    setFormMimeType(proj.mimeType);
    setFormFileSizeBytes(proj.fileSizeBytes);
    setFormFileName(proj.fileName);
    setFormHighlights([...proj.architectureHighlights]);
    setFormMetrics([...proj.metrics]);
    setSelectedFileName(proj.fileName || '');
    setSelectedFileSize(proj.fileSizeBytes ? formatFileSize(proj.fileSizeBytes) : '');
    setUploadPercent(0);
    setUploadState('idle');
    setUploadStatusText('');
    setMediaUploadError(null);

    // If external link or embed, open URL tab; if uploaded video, open video tab; else photo
    if (proj.videoUrl && (extractInstagramId(proj.videoUrl) || extractYouTubeId(proj.videoUrl) || extractVimeoId(proj.videoUrl) || proj.mediaSource === 'external_video' || proj.videoUrl.startsWith('http'))) {
      setMediaTab('url');
    } else if (proj.videoUrl) {
      setMediaTab('video');
    } else if (proj.imageUrl && proj.imageUrl.startsWith('http') && !proj.imageUrl.startsWith('/uploads') && !proj.imageUrl.startsWith('data:')) {
      setMediaTab('url');
    } else {
      setMediaTab('photo');
    }
    setCategoryMenuOpen(false);
    setIsAddingCategory(false);
    setNewCategoryName('');
    setCategoryActionError(null);
    setIsModalOpen(true);
  };

  // Cancel any ongoing upload
  const handleCancelUpload = () => {
    if (cancelUploadRef.current) {
      cancelUploadRef.current();
      cancelUploadRef.current = null;
    }
    setIsUploadingMedia(false);
    setUploadState('idle');
    setUploadPercent(0);
    setUploadStatusText('Upload canceled.');
    setMediaUploadError('Upload was canceled by user.');
    if (formVideoUrl.startsWith('blob:')) {
      setFormVideoUrl('');
    }
    if (formImageUrl.startsWith('blob:')) {
      setFormImageUrl('');
    }
    if (videoFileInputRef.current) videoFileInputRef.current.value = '';
    if (imageFileInputRef.current) imageFileInputRef.current.value = '';
  };

  // Image File Picker (Direct photo upload without loading bar or percentage)
  const uploadImageFile = async (file: File) => {
    // Validate image format & size (up to 50MB)
    const validation = validatePhotoFile(file, 50);
    if (!validation.valid) {
      setMediaUploadError(validation.error || 'Please select a valid image file.');
      if (imageFileInputRef.current) imageFileInputRef.current.value = '';
      return;
    }

    setMediaUploadError(null);
    setSelectedFileName(file.name);
    setSelectedFileSize(formatFileSize(file.size));
    pendingImageFileRef.current = file;

    // Instant local preview for immediate visual feedback
    const localPreviewUrl = URL.createObjectURL(file);
    setFormImageUrl(localPreviewUrl);
    setFormVideoUrl('');

    // Background cloud upload with reliable photo fallback
    const uploadPromise = uploadMediaToCloud(file, {
      folder: 'images',
      projectId: formId || 'proj-media'
    }).then((result) => {
      if (result && result.url && !result.url.startsWith('blob:')) {
        setFormImageUrl(result.url);
        setFormMediaSource('uploaded_photo');
        setFormStoragePath(result.storagePath);
        setFormMimeType(result.mimeType);
        setFormFileSizeBytes(result.fileSizeBytes);
        setFormFileName(file.name);
        setMediaUploadError(null);
      }
      return result;
    }).catch(async (err) => {
      console.warn('Background image upload note:', err);
      try {
        const compactDataUrl = await compressImageToDataUrl(file);
        if (compactDataUrl) {
          setFormImageUrl(compactDataUrl);
          setFormMediaSource('uploaded_photo');
          setFormMimeType('image/jpeg');
          setFormFileName(file.name);
          setMediaUploadError(null);
          return {
            url: compactDataUrl,
            provider: 'firebase' as const,
            filename: file.name,
            storagePath: '',
            mimeType: 'image/jpeg',
            fileSizeBytes: compactDataUrl.length
          };
        }
      } catch (compressErr) {
        console.warn('Image compression fallback note:', compressErr);
      }
      setMediaUploadError('Photo could not be uploaded to cloud storage. Please try a smaller image or paste an image URL.');
      return null;
    });

    activeUploadPromiseRef.current = uploadPromise;
  };

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) uploadImageFile(file);
  };

  // Video File Picker (Direct video upload without loading bar or percentage)
  const uploadVideoFile = async (file: File) => {
    // Validate video format & size (up to 500MB)
    const validation = validateVideoFile(file, 500);
    if (!validation.valid) {
      setMediaUploadError(validation.error || 'Please select a valid video file (MP4, WebM).');
      if (videoFileInputRef.current) videoFileInputRef.current.value = '';
      return;
    }

    setMediaUploadError(null);
    setSelectedFileName(file.name);
    setSelectedFileSize(formatFileSize(file.size));
    pendingVideoFileRef.current = file;

    // Instant local preview
    const localPreviewUrl = URL.createObjectURL(file);
    setFormVideoUrl(localPreviewUrl);
    setFormImageUrl('');

    // Background cloud upload
    const uploadPromise = uploadMediaToCloud(file, {
      folder: 'videos',
      projectId: formId || 'proj-media'
    }).then((result) => {
      if (result && result.url && !result.url.startsWith('blob:')) {
        setFormVideoUrl(result.url);
        setFormMediaSource('uploaded_video');
        setFormStoragePath(result.storagePath);
        setFormMimeType(result.mimeType);
        setFormFileSizeBytes(result.fileSizeBytes);
        setFormFileName(file.name);
        setMediaUploadError(null);
      }
      return result;
    }).catch((err) => {
      console.warn('Background video upload note:', err);
      setMediaUploadError(
        'Cloud storage upload failed for this video file. Please paste a direct video/embed URL or configure Supabase/Firebase Storage permissions.'
      );
      return null;
    });

    activeUploadPromiseRef.current = uploadPromise;
  };

  const handleVideoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) uploadVideoFile(file);
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formTitle.trim()) {
      showToast('Error: Project Title cannot be empty.');
      return;
    }

    // Capture file references and IDs before resetting form
    const videoFileToUpload = pendingVideoFileRef.current;
    const imageFileToUpload = pendingImageFileRef.current;
    const inFlightUploadPromise = activeUploadPromiseRef.current;
    const targetProjectId = formId || editingProject?.id || `proj-${Date.now()}`;
    const isNew = isCreatingNew;

    let finalVideoUrl = formVideoUrl;
    let finalImageUrl = formImageUrl;

    const parsedTech = formTechStack
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0);

    // Identify exact mediaSource cleanly (normalizing Instagram URLs to strip tracking params)
    let detectedMediaSource: Project['mediaSource'] = formMediaSource;
    const parsedVid = finalVideoUrl ? parseMediaUrl(finalVideoUrl) : null;
    if (parsedVid?.platform === 'instagram') {
      finalVideoUrl = parsedVid.normalizedUrl;
      detectedMediaSource = 'instagram_embed';
    } else if (parsedVid?.platform === 'youtube') {
      detectedMediaSource = 'youtube_embed';
    } else if (
      finalVideoUrl &&
      (formMediaSource === 'uploaded_video' ||
        formStoragePath ||
        finalVideoUrl.startsWith('/uploads') ||
        finalVideoUrl.includes('supabase.co'))
    ) {
      detectedMediaSource = 'uploaded_video';
    } else if (finalVideoUrl) {
      detectedMediaSource = 'external_video';
    } else if (finalImageUrl) {
      detectedMediaSource = 'uploaded_photo';
    }

    let detectedMediaType: Project['mediaType'] = 'image';
    if (finalVideoUrl.trim()) {
      // Strictly ONE media mode: video URL replaces any old imageUrl
      finalImageUrl = '';
      detectedMediaType = 'video';
    } else if (finalImageUrl.trim()) {
      finalVideoUrl = '';
      detectedMediaType = 'image';
    }

    const updatedProject: Project = {
      id: targetProjectId,
      title: formTitle.trim(),
      subtitle: formSubtitle.trim() || 'Engineered by Tech Base Axis',
      category: formCategory,
      status: formStatus,
      year: formYear.trim() || '2026',
      featured: formFeatured,
      description: formDescription.trim() || 'High-performance production architecture built for scale.',
      fullOverview: formFullOverview.trim() || formDescription.trim() || 'Production system architecture overview.',
      architectureHighlights: formHighlights.length > 0 ? formHighlights : ['High-availability fault tolerant infrastructure'],
      metrics: formMetrics.length > 0 ? formMetrics : [{ label: 'Uptime', value: '99.99%' }],
      techStack: parsedTech.length > 0 ? parsedTech : ['TypeScript', 'React 19', 'Tailwind CSS'],
      demoUrl: formDemoUrl.trim() || undefined,
      githubUrl: formGithubUrl.trim() || undefined,
      imageUrl: finalImageUrl.trim() || undefined,
      videoUrl: finalVideoUrl.trim() || undefined,
      mediaType: detectedMediaType,
      mediaSource: detectedMediaSource,
      storagePath: formStoragePath || undefined,
      mimeType: formMimeType || undefined,
      fileSizeBytes: formFileSizeBytes || undefined,
      fileName: formFileName || videoFileToUpload?.name || undefined,
      createdAt: editingProject?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    // 1. INSTANT ZERO-DELAY PUBLISH (0ms):
    // Save to app state and close modal instantly so the admin NEVER waits on video upload
    if (isNew) {
      onCreateProject(updatedProject);
      showToast(`New project "${updatedProject.title}" published! Live on website.`);
    } else {
      onUpdateProject(updatedProject);
      showToast(`Project "${updatedProject.title}" updated! Live on website.`);
    }

    // Modal closes immediately
    resetFormState();
    setIsModalOpen(false);

    // 2. NON-BLOCKING BACKGROUND SYNC:
    // If media is still uploading or has a pending file, finish syncing it to cloud storage
    // and update the project with the permanent URL (or notify clearly if cloud storage rejects it).
    if (finalVideoUrl.startsWith('blob:') && (videoFileToUpload || inFlightUploadPromise)) {
      (async () => {
        try {
          let cloudRes: any = null;
          if (inFlightUploadPromise) {
            try {
              cloudRes = await inFlightUploadPromise;
            } catch (_) {}
          }
          if ((!cloudRes || !cloudRes.url || cloudRes.url.startsWith('blob:')) && videoFileToUpload) {
            try {
              cloudRes = await uploadMediaToCloud(videoFileToUpload, { folder: 'videos', projectId: targetProjectId });
            } catch (_) {}
          }

          if (cloudRes && cloudRes.url && !cloudRes.url.startsWith('blob:')) {
            const upgradedProject: Project = {
              ...updatedProject,
              videoUrl: cloudRes.url,
              imageUrl: undefined,
              mediaType: 'video',
              mediaSource: 'uploaded_video',
              storagePath: cloudRes.storagePath || updatedProject.storagePath,
              mimeType: cloudRes.mimeType || updatedProject.mimeType,
              fileSizeBytes: cloudRes.fileSizeBytes || updatedProject.fileSizeBytes,
              fileName: videoFileToUpload?.name || updatedProject.fileName,
              updatedAt: new Date().toISOString()
            };
            onUpdateProject(upgradedProject);
            showToast(`Video synced to cloud for "${updatedProject.title}".`);
          } else {
            showToast(`Warning: Video for "${updatedProject.title}" could not be saved to cloud storage. Use the URL tab or check storage permissions.`);
          }
        } catch (syncErr) {
          console.warn('Background project video upload sync note:', syncErr);
          showToast(`Warning: Video upload failed for "${updatedProject.title}".`);
        }
      })();
    }

    if (finalImageUrl.startsWith('blob:') && (imageFileToUpload || inFlightUploadPromise)) {
      (async () => {
        try {
          let cloudRes: any = null;
          if (inFlightUploadPromise) {
            try {
              cloudRes = await inFlightUploadPromise;
            } catch (_) {}
          }
          if ((!cloudRes || !cloudRes.url || cloudRes.url.startsWith('blob:')) && imageFileToUpload) {
            try {
              cloudRes = await uploadMediaToCloud(imageFileToUpload, { folder: 'images', projectId: targetProjectId });
            } catch (_) {}
          }

          let finalPersistedImageUrl =
            cloudRes && cloudRes.url && !cloudRes.url.startsWith('blob:') ? cloudRes.url : '';

          if (!finalPersistedImageUrl && imageFileToUpload) {
            try {
              finalPersistedImageUrl = await compressImageToDataUrl(imageFileToUpload);
            } catch (compressErr) {
              console.warn('Background photo compression fallback note:', compressErr);
            }
          }

          if (finalPersistedImageUrl) {
            const upgradedProject: Project = {
              ...updatedProject,
              imageUrl: finalPersistedImageUrl,
              videoUrl: undefined,
              mediaType: 'image',
              mediaSource: 'uploaded_photo',
              storagePath: cloudRes?.storagePath || updatedProject.storagePath,
              updatedAt: new Date().toISOString()
            };
            onUpdateProject(upgradedProject);
            showToast(`Photo saved permanently for "${updatedProject.title}".`);
          } else {
            showToast(`Warning: Photo for "${updatedProject.title}" could not be saved to cloud storage. Try a smaller image or paste an image URL.`);
          }
        } catch (syncErr) {
          console.warn('Background project photo upload sync note:', syncErr);
          showToast(`Warning: Photo upload failed for "${updatedProject.title}".`);
        }
      })();
    }
  };

  const handleDelete = (proj: Project) => {
    onDeleteProject(proj.id);
    showToast(`Project "${proj.title}" deleted.`);
    if (editingProject?.id === proj.id) {
      setEditingProject(null);
    }
  };

  const handleClearAll = () => {
    if (onClearAllProjects) {
      onClearAllProjects();
    }
    showToast('All projects cleared. Public portfolio page is clean.');
  };

  // Instagram / YouTube / Vimeo link detection helpers
  const isInstagram = Boolean(extractInstagramId(formVideoUrl));
  const isYouTube = Boolean(extractYouTubeId(formVideoUrl));
  const isVimeo = Boolean(extractVimeoId(formVideoUrl));

  return (
    <div className="space-y-8 animate-in fade-in duration-200 text-neutral-100">
      {/* Toast Alert - Tech Base Axis Theme */}
      {toastMessage && (
        <div className="fixed top-6 right-4 sm:right-6 z-50 flex items-center gap-3 px-4 py-3 rounded-2xl bg-[#0c0d12]/95 border border-neutral-800 hover:border-[#e61e2b]/50 text-white shadow-[0_15px_45px_rgba(0,0,0,0.85),0_0_20px_rgba(230,30,43,0.2)] backdrop-blur-xl animate-in slide-in-from-top-2 overflow-hidden group">
          <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-[#e61e2b] to-transparent shadow-[0_0_12px_#e61e2b]" />
          <div className="w-7 h-7 rounded-lg bg-[#e61e2b]/15 text-[#e61e2b] border border-[#e61e2b]/30 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4 text-[#e61e2b]" />
          </div>
          <span className="text-xs sm:text-sm font-mono text-neutral-100">{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-neutral-400 hover:text-[#e61e2b] hover:bg-neutral-800/80 p-1 rounded-lg transition-colors ml-2 cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Cloud Sync Warning Banner (shown only if Supabase Storage rejects a save) */}
      {syncWarning && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/60 px-4 py-3 flex items-start justify-between gap-3 text-xs font-mono text-amber-200">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-amber-300">Cloud Storage Sync Failed — Saved Temporarily Only</p>
              <p className="text-amber-200/90 mt-0.5">{syncWarning}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSyncWarning(null)}
            className="text-amber-300 hover:text-white p-1 cursor-pointer shrink-0"
            aria-label="Dismiss warning"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Top Banner Control Center */}
      <div className="obsidian-card rounded-2xl border border-neutral-800 p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
                <FolderGit2 className="w-5 h-5 text-[#e61e2b]" />
                <span>Projects &amp; Media Control Center</span>
              </h2>

              {cloudHealth && (
                <button
                  type="button"
                  onClick={() => setShowCloudHelpModal(true)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-mono flex items-center gap-1.5 border transition-all cursor-pointer ${
                    cloudHealth.online
                      ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-300 hover:bg-emerald-900/60'
                      : 'bg-amber-950/70 border-amber-500/40 text-amber-300 hover:bg-amber-900/60'
                  }`}
                  title="Click for cloud synchronization details"
                >
                  <Database className="w-3 h-3 shrink-0" />
                  <span>{cloudHealth.online ? 'Cloud Firestore: Live Sync' : 'Hybrid Cloud Bridge Active'}</span>
                  <Info className="w-3 h-3 text-neutral-400" />
                </button>
              )}
            </div>
            <p className="text-xs text-neutral-400 mt-1 font-mono">
              Direct MP4/WebM video uploads, photos, and Instagram Reels synchronized in real time across all visitor devices.
            </p>
          </div>

          {/* Action buttons */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => onNavigate('projects')}
              className="px-3.5 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-800 text-xs font-mono flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Preview how projects look on the public page"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#e61e2b]" />
              <span>View Public Projects</span>
            </button>

            {/* Clear All Projects button */}
            <button
              type="button"
              onClick={() => {
                if (window.confirm('Are you sure you want to delete all current projects? This clears the showcase permanently so you can publish your own projects.')) {
                  if (onClearAllProjects) {
                    onClearAllProjects();
                  }
                  showToast('All projects deleted. Your showcase is now clean!');
                }
              }}
              className="px-3.5 py-2 rounded-xl bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 hover:text-white border border-rose-800/60 text-xs font-mono flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Delete all projects from the website"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-400" />
              <span>Clear All</span>
            </button>

            <button
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2 rounded-xl bg-[#e61e2b] hover:bg-red-500 text-white font-mono text-xs font-bold flex items-center gap-1.5 transition-colors shadow-lg shadow-red-600/30 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add New Project</span>
            </button>
          </div>
        </div>

        {/* Feature Highlights Pill Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-neutral-800/80">
          <div className="p-3 rounded-xl bg-neutral-900/60 border border-neutral-800 flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-pink-950/60 border border-pink-500/30 flex items-center justify-center text-pink-400 shrink-0">
              <Instagram className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-white font-mono">Instagram Reel Player</div>
              <div className="text-[11px] text-neutral-400">Paste any reel link &amp; it plays smoothly like a media player.</div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-neutral-900/60 border border-neutral-800 flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-red-950/60 border border-red-500/30 flex items-center justify-center text-[#e61e2b] shrink-0">
              <Upload className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-white font-mono">Photo &amp; Video Upload</div>
              <div className="text-[11px] text-neutral-400">Upload direct images, MP4 videos, or web links.</div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-neutral-900/60 border border-neutral-800 flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-emerald-950/60 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-white font-mono">Instant Live Sync</div>
              <div className="text-[11px] text-neutral-400">Saved projects immediately update on the client website.</div>
            </div>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-4">
        {/* Category filters with smooth horizontal swipe */}
        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar pb-1 sm:pb-0 -mx-1 px-1">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setFilterCategory(cat)}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                filterCategory === cat
                  ? 'bg-[#e61e2b] text-white font-bold shadow-md shadow-red-600/25'
                  : 'bg-neutral-900/80 text-neutral-400 hover:text-white border border-neutral-800'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
          <input
            type="text"
            placeholder="Search projects..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 bg-neutral-900 border border-neutral-800 rounded-xl text-xs font-mono text-white focus:outline-none focus:border-[#e61e2b]"
          />
        </div>
      </div>

      {/* Projects Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {filteredProjects.map((proj) => (
          <div
            key={proj.id}
            className="obsidian-card rounded-2xl border border-neutral-800 p-5 flex flex-col justify-between hover:border-neutral-700 transition-all group relative"
          >
            <div>
              {/* Card Top Meta */}
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-neutral-900 text-neutral-300 border border-neutral-800">
                    {proj.category}
                  </span>
                  <span className="text-[10px] font-mono text-neutral-500">{proj.year}</span>
                </div>

                <div className="flex items-center gap-2">
                  {proj.videoUrl && extractInstagramId(proj.videoUrl) && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-pink-950/80 text-pink-300 border border-pink-500/40 flex items-center gap-1 font-semibold">
                      <Instagram className="w-3 h-3 text-pink-400" />
                      <span>Reel Player</span>
                    </span>
                  )}

                  {proj.videoUrl && !extractInstagramId(proj.videoUrl) && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-red-950/80 text-red-300 border border-red-500/40 flex items-center gap-1 font-semibold">
                      <Film className="w-3 h-3 text-red-400" />
                      <span>Video</span>
                    </span>
                  )}

                  {proj.imageUrl && !proj.videoUrl && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-neutral-900 text-neutral-400 border border-neutral-800 flex items-center gap-1">
                      <ImageIcon className="w-3 h-3 text-neutral-400" />
                      <span>Photo</span>
                    </span>
                  )}

                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-neutral-900 text-[#e61e2b] border border-red-600/30">
                    {proj.status}
                  </span>
                </div>
              </div>

              {/* Media Preview in Card */}
              {(proj.imageUrl || proj.videoUrl) ? (
                <div className="mb-4 rounded-xl overflow-hidden border border-neutral-800">
                  <ProjectMediaPlayer
                    imageUrl={proj.imageUrl}
                    videoUrl={proj.videoUrl}
                    title={proj.title}
                    compact={true}
                  />
                </div>
              ) : (
                <div className="mb-4 p-6 rounded-xl bg-neutral-900/60 border border-dashed border-neutral-800 text-center text-xs font-mono text-neutral-500 flex flex-col items-center gap-2">
                  <Upload className="w-5 h-5 text-neutral-600" />
                  <span>No photo or video attached yet. Click Edit to upload.</span>
                </div>
              )}

              {/* Title & Subtitle */}
              <h3 className="text-lg font-bold text-white mb-1 group-hover:text-red-400 transition-colors">
                {proj.title}
              </h3>
              <div className="text-xs font-mono text-[#e61e2b] mb-2">{proj.subtitle}</div>
              <p className="text-xs text-neutral-400 leading-relaxed line-clamp-2 mb-4">
                {proj.description}
              </p>

              {/* Tech Stack Pills */}
              <div className="flex flex-wrap gap-1.5 mb-4">
                {proj.techStack.slice(0, 5).map((t, i) => (
                  <span
                    key={i}
                    className="px-2 py-0.5 rounded text-[10px] font-mono bg-neutral-950 text-neutral-300 border border-neutral-800"
                  >
                    {t}
                  </span>
                ))}
                {proj.techStack.length > 5 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-mono text-neutral-500">
                    +{proj.techStack.length - 5} more
                  </span>
                )}
              </div>
            </div>

            {/* Bottom Actions Toolbar */}
            <div className="pt-3 border-t border-neutral-800 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => openEditModal(proj)}
                className="flex-1 py-2 px-3 rounded-xl bg-neutral-900 hover:bg-[#e61e2b] text-white text-xs font-mono font-semibold border border-neutral-800 hover:border-red-500 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Project &amp; Media</span>
              </button>

              <button
                type="button"
                onClick={() => handleDelete(proj)}
                className="p-2 rounded-xl bg-neutral-900 hover:bg-rose-950/40 text-neutral-400 hover:text-rose-400 border border-neutral-800 transition-colors cursor-pointer"
                title="Delete project"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {filteredProjects.length === 0 && (
        <div className="text-center py-16 obsidian-card rounded-2xl border border-neutral-800 p-8">
          <Terminal className="w-10 h-10 text-neutral-600 mx-auto mb-3" />
          <h3 className="text-base font-bold text-white mb-1">
            {projects.length === 0 ? 'No Projects Uploaded Yet' : 'No projects match your filter'}
          </h3>
          <p className="text-xs text-neutral-400 mb-5 font-mono max-w-md mx-auto">
            {projects.length === 0
              ? 'The public Project page is currently hidden and clean. Once you upload photos, videos, or Instagram Reels and save, they will appear publicly.'
              : 'Try clearing your search query or selecting "All" categories.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2 rounded-xl bg-[#e61e2b] text-white text-xs font-mono font-bold hover:bg-red-500 cursor-pointer flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Create &amp; Upload Project</span>
            </button>
          </div>
        </div>
      )}

      {/* EDIT / CREATE PROJECT MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md overflow-y-auto">
          <div className="relative w-full max-w-4xl my-3 sm:my-8 p-4 sm:p-6 lg:p-8 rounded-2xl bg-[#111115] border border-red-600/40 shadow-2xl space-y-5 sm:space-y-6 max-h-[94vh] overflow-y-auto text-neutral-100">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-4 border-b border-neutral-800 pr-10 sm:pr-0">
              <div>
                <div className="text-xs font-mono text-[#e61e2b] uppercase tracking-wider mb-1 flex items-center gap-1.5">
                  <FolderGit2 className="w-4 h-4" />
                  <span>{isCreatingNew ? 'Create New Showcase Project' : 'Edit Project Details & Media'}</span>
                </div>
                <h3 className="text-lg sm:text-2xl font-bold text-white">
                  {isCreatingNew ? 'Add New Engineering Project' : formTitle || 'Edit Project'}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="absolute top-4 right-4 sm:top-5 sm:right-5 p-2 rounded-lg bg-neutral-800 text-neutral-400 hover:text-white hover:bg-neutral-700 transition-colors cursor-pointer z-10"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProject} className="space-y-6">
              {/* MEDIA SECTION: PHOTO & VIDEO */}
              <div className="p-5 rounded-2xl bg-neutral-900/90 border border-neutral-800 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Film className="w-4 h-4 text-[#e61e2b]" />
                    <h4 className="text-sm font-bold font-mono text-white">
                      Media Showcase: Photo, Video &amp; URL
                    </h4>
                  </div>

                  {/* Switch between Photo, Video, and URL */}
                  <div className="flex items-center gap-1 bg-black/60 p-1 rounded-xl border border-neutral-800">
                    <button
                      type="button"
                      onClick={() => setMediaTab('photo')}
                      className={`px-3 py-1 rounded-lg text-xs font-mono font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                        mediaTab === 'photo'
                          ? 'bg-[#e61e2b] text-white shadow-sm'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>Photo</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setMediaTab('video')}
                      className={`px-3 py-1 rounded-lg text-xs font-mono font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                        mediaTab === 'video'
                          ? 'bg-[#e61e2b] text-white shadow-sm'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      <Video className="w-3.5 h-3.5" />
                      <span>Video</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setMediaTab('url')}
                      className={`px-3 py-1 rounded-lg text-xs font-mono font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                        mediaTab === 'url'
                          ? 'bg-[#e61e2b] text-white shadow-sm'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>URL</span>
                    </button>
                  </div>
                </div>

                {mediaUploadError && (
                  <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-600/40 text-rose-300 text-xs font-mono">
                    {mediaUploadError}
                  </div>
                )}

                {/* 1. DIRECT VIDEO FILE UPLOAD CONTROLS */}
                {mediaTab === 'video' && (
                  <div className="space-y-4">
                    {/* Direct Video File Upload Area with Drag & Drop */}
                    <div 
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        const file = e.dataTransfer.files?.[0];
                        if (file) uploadVideoFile(file);
                      }}
                      className="p-4 rounded-xl bg-black/60 border border-neutral-800 space-y-3 transition-colors hover:border-neutral-700"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="text-xs font-mono font-bold text-white flex items-center gap-1.5">
                            <Upload className="w-4 h-4 text-[#e61e2b]" />
                            <span>Direct Video File Upload</span>
                          </div>
                          <div className="text-[11px] font-mono text-neutral-400 mt-0.5">
                            Select or drop MP4, WebM, or MOV directly from your device for instant cloud upload.
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <input
                            ref={videoFileInputRef}
                            type="file"
                            accept="video/mp4,video/webm,video/ogg,video/quicktime,video/x-m4v"
                            onChange={handleVideoFileChange}
                            disabled={isUploadingMedia}
                            className="hidden"
                          />
                          <button
                            type="button"
                            disabled={isUploadingMedia}
                            onClick={() => videoFileInputRef.current?.click()}
                            className="px-4 py-2 rounded-xl bg-[#e61e2b] hover:bg-red-500 disabled:opacity-50 text-white font-mono text-xs font-bold flex items-center gap-2 transition-all shadow-md shadow-red-600/30 cursor-pointer"
                          >
                            <FileVideo className="w-4 h-4" />
                            <span>Upload Video File</span>
                          </button>
                        </div>
                      </div>

                      {/* Selected Video File Details - CLEAN: NO progress bar, NO percentage, NO uploading text */}
                      {(selectedFileName || formVideoUrl) && mediaTab === 'video' && (
                        <div className="p-3.5 rounded-xl bg-neutral-900 border border-neutral-800 flex items-center justify-between text-xs font-mono animate-in fade-in">
                          <div className="flex items-center gap-2 truncate max-w-[280px] sm:max-w-[420px]">
                            <FileVideo className="w-4 h-4 text-red-400 shrink-0" />
                            <span className="font-semibold text-white truncate">{selectedFileName || 'Video file'}</span>
                            {selectedFileSize && (
                              <span className="text-neutral-400 text-[11px] shrink-0">({selectedFileSize})</span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="px-2.5 py-1 rounded-md text-[10px] font-mono bg-emerald-950 text-emerald-300 border border-emerald-500/40 flex items-center gap-1 font-semibold">
                              <Check className="w-3 h-3 text-emerald-400" />
                              <span>Video Ready</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setFormVideoUrl('');
                                setSelectedFileName('');
                                setSelectedFileSize('');
                                pendingVideoFileRef.current = null;
                                if (videoFileInputRef.current) videoFileInputRef.current.value = '';
                              }}
                              className="px-2 py-0.5 rounded text-[10px] font-mono bg-neutral-800 text-neutral-400 hover:text-white border border-neutral-700 cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Video Player Live Preview */}
                    {formVideoUrl && (
                      <div className="mt-4 pt-3 border-t border-neutral-800">
                        <div className="flex items-center justify-between mb-2">
                          <div className="text-xs font-mono text-neutral-400 flex items-center gap-1.5">
                            <Play className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Live Media Player Preview:</span>
                          </div>
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-950 text-emerald-400 border border-emerald-500/30 flex items-center gap-1 font-semibold">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Live Video Ready for Portfolio</span>
                          </span>
                        </div>
                        <div className="rounded-xl overflow-hidden border border-neutral-800 bg-black">
                          <ProjectMediaPlayer
                            videoUrl={formVideoUrl}
                            imageUrl={undefined}
                            title={formTitle || 'Preview'}
                            compact={true}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* 2. DIRECT PHOTO FILE UPLOAD CONTROLS */}
                {mediaTab === 'photo' && (
                  <div className="space-y-4">
                    {/* Direct Photo File Upload Area with Drag & Drop */}
                    <div 
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        const file = e.dataTransfer.files?.[0];
                        if (file) uploadImageFile(file);
                      }}
                      className="p-4 rounded-xl bg-black/60 border border-neutral-800 space-y-3 transition-colors hover:border-neutral-700"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="text-xs font-mono font-bold text-white flex items-center gap-1.5">
                            <Upload className="w-4 h-4 text-[#e61e2b]" />
                            <span>Direct Photo File Upload</span>
                          </div>
                          <div className="text-[11px] font-mono text-neutral-400 mt-0.5">
                            Select or drop PNG, JPG, WebP, or SVG directly from your device for instant cloud upload.
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <input
                            ref={imageFileInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handleImageFileChange}
                            disabled={isUploadingMedia}
                            className="hidden"
                          />
                          <button
                            type="button"
                            disabled={isUploadingMedia}
                            onClick={() => imageFileInputRef.current?.click()}
                            className="px-4 py-2 rounded-xl bg-[#e61e2b] hover:bg-red-500 disabled:opacity-50 text-white font-mono text-xs font-bold flex items-center gap-2 transition-all shadow-md shadow-red-600/30 cursor-pointer"
                          >
                            <FileImage className="w-4 h-4" />
                            <span>Upload Photo File</span>
                          </button>
                        </div>
                      </div>

                      {/* Selected Photo Details - CLEAN: NO progress bar, NO percentage, NO uploading text */}
                      {(selectedFileName || formImageUrl) && mediaTab === 'photo' && (
                        <div className="p-3.5 rounded-xl bg-neutral-900 border border-neutral-800 flex items-center justify-between text-xs font-mono animate-in fade-in">
                          <div className="flex items-center gap-2 truncate max-w-[280px] sm:max-w-[420px]">
                            <FileImage className="w-4 h-4 text-emerald-400 shrink-0" />
                            <span className="font-semibold text-white truncate">{selectedFileName || 'Photo file'}</span>
                            {selectedFileSize && (
                              <span className="text-neutral-400 text-[11px] shrink-0">({selectedFileSize})</span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="px-2.5 py-1 rounded-md text-[10px] font-mono bg-emerald-950 text-emerald-300 border border-emerald-500/40 flex items-center gap-1 font-semibold">
                              <Check className="w-3 h-3 text-emerald-400" />
                              <span>Photo Ready</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setFormImageUrl('');
                                setSelectedFileName('');
                                setSelectedFileSize('');
                                pendingImageFileRef.current = null;
                                if (imageFileInputRef.current) imageFileInputRef.current.value = '';
                              }}
                              className="px-2 py-0.5 rounded text-[10px] font-mono bg-neutral-800 text-neutral-400 hover:text-white border border-neutral-700 cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Image Live Preview */}
                    {formImageUrl && (
                      <div className="mt-4 pt-3 border-t border-neutral-800">
                        <div className="flex items-center justify-between mb-2">
                          <div className="text-xs font-mono text-neutral-400 flex items-center gap-1.5">
                            <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Photo Preview:</span>
                          </div>
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-950 text-emerald-400 border border-emerald-500/30 flex items-center gap-1 font-semibold">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Live Cloud Photo Ready</span>
                          </span>
                        </div>
                        <div className="w-full max-h-56 rounded-xl overflow-hidden border border-neutral-800 bg-black">
                          <img
                            src={formImageUrl}
                            alt="Preview"
                            className="w-full h-full object-cover max-h-56"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* 3. MULTI-PLATFORM URL LINK SECTION */}
                {mediaTab === 'url' && (
                  <div className="space-y-4 animate-in fade-in">
                    <div className="p-4 rounded-xl bg-black/60 border border-neutral-800 space-y-3">
                      <div className="flex gap-2">
                        <input
                          type="url"
                          placeholder="Paste YouTube, Instagram Reel, Vimeo, Loom, Dailymotion, Google Drive, Facebook, .mp4, or image URL"
                          value={formVideoUrl || formImageUrl}
                          onChange={(e) => {
                            const val = e.target.value.trim();
                            setMediaUploadError(null);
                            setFormStoragePath(undefined);
                            setFormMimeType(undefined);
                            setFormFileSizeBytes(undefined);
                            setFormFileName(undefined);
                            pendingVideoFileRef.current = null;
                            pendingImageFileRef.current = null;

                            if (!val) {
                              setFormVideoUrl('');
                              setFormImageUrl('');
                              setFormMediaSource(undefined);
                              return;
                            }

                            const parsed = parseMediaUrl(val);
                            if (!parsed) {
                              // Keep raw text while user is still typing a URL
                              setFormVideoUrl(val);
                              setFormImageUrl('');
                              setFormMediaSource('external_video');
                              return;
                            }

                            if (parsed.platform === 'image') {
                              setFormImageUrl(parsed.normalizedUrl);
                              setFormVideoUrl('');
                              setFormMediaSource('uploaded_photo');
                            } else if (parsed.platform === 'instagram') {
                              setFormVideoUrl(parsed.normalizedUrl);
                              setFormImageUrl('');
                              setFormMediaSource('instagram_embed');
                            } else if (parsed.platform === 'youtube') {
                              setFormVideoUrl(parsed.normalizedUrl);
                              setFormImageUrl('');
                              setFormMediaSource('youtube_embed');
                            } else {
                              setFormVideoUrl(parsed.normalizedUrl);
                              setFormImageUrl('');
                              setFormMediaSource('external_video');
                            }
                          }}
                          className="flex-1 px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-xs font-mono text-white focus:outline-none focus:border-[#e61e2b]"
                        />

                        {(formVideoUrl || formImageUrl) && (
                          <button
                            type="button"
                            onClick={() => {
                              setFormVideoUrl('');
                              setFormImageUrl('');
                              setFormMediaSource(undefined);
                              setFormStoragePath(undefined);
                              setFormMimeType(undefined);
                              setFormFileSizeBytes(undefined);
                              setFormFileName(undefined);
                              setUploadState('idle');
                            }}
                            className="px-3 py-2 rounded-xl bg-neutral-800 text-neutral-400 hover:text-white text-xs font-mono cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>

                      {/* Live Platform Detection Badges */}
                      <div className="flex items-center gap-2 flex-wrap pt-1">
                        {isInstagram && (
                          <span className="px-2.5 py-1 rounded-md text-[11px] font-mono bg-pink-950 text-pink-300 border border-pink-500/40 flex items-center gap-1.5 font-semibold animate-in fade-in">
                            <Instagram className="w-3.5 h-3.5 text-pink-400" />
                            <span>Instagram Reel Detected • Clean URL • Redirect Blocked</span>
                          </span>
                        )}

                        {isYouTube && (
                          <span className="px-2.5 py-1 rounded-md text-[11px] font-mono bg-red-950 text-red-300 border border-red-500/40 flex items-center gap-1.5 font-semibold animate-in fade-in">
                            <Youtube className="w-3.5 h-3.5 text-red-400" />
                            <span>YouTube HD Inline Player Detected</span>
                          </span>
                        )}

                        {isVimeo && (
                          <span className="px-2.5 py-1 rounded-md text-[11px] font-mono bg-sky-950 text-sky-300 border border-sky-500/40 flex items-center gap-1.5 font-semibold animate-in fade-in">
                            <Video className="w-3.5 h-3.5 text-sky-400" />
                            <span>Vimeo HD Inline Player Detected</span>
                          </span>
                        )}

                        {!isInstagram && !isYouTube && !isVimeo && formVideoUrl && (() => {
                          const p = parseMediaUrl(formVideoUrl);
                          return (
                            <span className="px-2.5 py-1 rounded-md text-[11px] font-mono bg-blue-950 text-blue-300 border border-blue-500/40 flex items-center gap-1.5 animate-in fade-in">
                              <Film className="w-3.5 h-3.5 text-blue-400" />
                              <span>{p?.label || 'Embedded Video Player'} Connected • Redirect Blocked</span>
                            </span>
                          );
                        })()}

                        {!formVideoUrl && formImageUrl && (
                          <span className="px-2.5 py-1 rounded-md text-[11px] font-mono bg-emerald-950 text-emerald-300 border border-emerald-500/40 flex items-center gap-1.5 animate-in fade-in">
                            <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Web Image URL Connected</span>
                          </span>
                        )}
                      </div>

                      {isInstagram && (
                        <div className="p-2.5 rounded-lg bg-amber-950/30 border border-amber-500/30 text-[11px] font-mono text-amber-200 leading-relaxed">
                          Instagram decides per Reel whether its embed plays inline or shows &quot;Watch on Instagram&quot;. Redirects are blocked here; for 100% guaranteed inline play on every Reel, either connect <code className="text-amber-300">INSTAGRAM_ACCESS_TOKEN</code> or upload the <code className="text-amber-300">.mp4</code> under the Video tab.
                        </div>
                      )}
                    </div>

                    {/* URL Live Player Preview */}
                    {formVideoUrl && (
                      <div className="mt-4 pt-3 border-t border-neutral-800">
                        <div className="flex items-center justify-between mb-2">
                          <div className="text-xs font-mono text-neutral-400 flex items-center gap-1.5">
                            <Play className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Live Media Player Preview:</span>
                          </div>
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-950 text-emerald-400 border border-emerald-500/30 flex items-center gap-1 font-semibold">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Live Video Ready for Portfolio</span>
                          </span>
                        </div>
                        <div className="rounded-xl overflow-hidden border border-neutral-800 bg-black">
                          <ProjectMediaPlayer
                            videoUrl={formVideoUrl}
                            imageUrl={undefined}
                            title={formTitle || 'Preview'}
                            compact={true}
                          />
                        </div>
                      </div>
                    )}

                    {!formVideoUrl && formImageUrl && (
                      <div className="mt-4 pt-3 border-t border-neutral-800">
                        <div className="flex items-center justify-between mb-2">
                          <div className="text-xs font-mono text-neutral-400 flex items-center gap-1.5">
                            <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Photo Preview:</span>
                          </div>
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-950 text-emerald-400 border border-emerald-500/30 flex items-center gap-1 font-semibold">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Live Photo Ready</span>
                          </span>
                        </div>
                        <div className="w-full max-h-56 rounded-xl overflow-hidden border border-neutral-800 bg-black">
                          <img
                            src={formImageUrl}
                            alt="Preview"
                            className="w-full h-full object-cover max-h-56"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* GENERAL INFORMATION */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-mono text-neutral-300 mb-1">
                    Project Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-neutral-900 border border-neutral-800 text-xs font-mono text-white focus:outline-none focus:border-[#e61e2b]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono text-neutral-300 mb-1">
                    Subtitle
                  </label>
                  <input
                    type="text"
                    value={formSubtitle}
                    onChange={(e) => setFormSubtitle(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-neutral-900 border border-neutral-800 text-xs font-mono text-white focus:outline-none focus:border-[#e61e2b]"
                  />
                </div>

                <div className="relative" ref={categoryDropdownRef}>
                  <label className="block text-xs font-mono text-neutral-300 mb-1">
                    Category
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setCategoryMenuOpen((prev) => !prev);
                      setCategoryActionError(null);
                    }}
                    className={`w-full px-3.5 py-2 rounded-xl bg-neutral-900 border text-xs font-mono text-white flex items-center justify-between gap-2 transition-colors cursor-pointer focus:outline-none ${
                      categoryMenuOpen
                        ? 'border-[#e61e2b] ring-1 ring-[#e61e2b]/40'
                        : 'border-neutral-800 hover:border-neutral-700'
                    }`}
                    aria-haspopup="listbox"
                    aria-expanded={categoryMenuOpen}
                  >
                    <span className="truncate">{formCategory || projectCategories[0] || 'Select Category'}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-neutral-400 shrink-0 transition-transform duration-200 ${
                        categoryMenuOpen ? 'rotate-180 text-[#e61e2b]' : ''
                      }`}
                    />
                  </button>

                  {categoryMenuOpen && (
                    <div className="absolute left-0 right-0 mt-1.5 z-50 rounded-xl bg-[#0d0e12] border border-neutral-700 shadow-2xl shadow-black/80 overflow-hidden">
                      {/* Header with top-right + Add button */}
                      <div className="flex items-center justify-between px-3 py-2 border-b border-neutral-800 bg-neutral-950/90">
                        <span className="text-[11px] font-mono text-neutral-400 uppercase tracking-wider">
                          Categories ({projectCategories.length})
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setIsAddingCategory((prev) => !prev);
                            setCategoryActionError(null);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#e61e2b] hover:bg-red-500 text-white text-[11px] font-mono font-bold transition-colors cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Add</span>
                        </button>
                      </div>

                      {/* Inline New Category Input */}
                      {isAddingCategory && (
                        <div className="p-2.5 border-b border-neutral-800 bg-neutral-900/70 space-y-2">
                          <div className="flex items-center gap-1.5">
                            <input
                              ref={newCategoryInputRef}
                              type="text"
                              value={newCategoryName}
                              onChange={(e) => {
                                setNewCategoryName(e.target.value);
                                if (categoryActionError) setCategoryActionError(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddCategory();
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  setIsAddingCategory(false);
                                  setNewCategoryName('');
                                  setCategoryActionError(null);
                                }
                              }}
                              placeholder="New category name..."
                              maxLength={60}
                              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-neutral-950 border border-neutral-700 text-xs font-mono text-white placeholder:text-neutral-500 focus:outline-none focus:border-[#e61e2b]"
                            />
                            <button
                              type="button"
                              disabled={isSavingCategories}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAddCategory();
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-[#e61e2b] hover:bg-red-500 disabled:opacity-50 text-white text-xs font-mono font-bold transition-colors cursor-pointer shrink-0 flex items-center justify-center"
                              title="Save category"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setIsAddingCategory(false);
                                setNewCategoryName('');
                                setCategoryActionError(null);
                              }}
                              className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 transition-colors cursor-pointer shrink-0"
                              title="Cancel"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          {categoryActionError && (
                            <p className="text-[11px] font-mono text-red-400">
                              {categoryActionError}
                            </p>
                          )}
                        </div>
                      )}

                      {!isAddingCategory && categoryActionError && (
                        <div className="px-3 py-1.5 border-b border-neutral-800 bg-red-950/30">
                          <p className="text-[11px] font-mono text-red-400">
                            {categoryActionError}
                          </p>
                        </div>
                      )}

                      {/* Category Options List with Delete icon */}
                      <ul className="max-h-56 overflow-y-auto divide-y divide-neutral-800/60" role="listbox">
                        {projectCategories.length === 0 && !formCategory && (
                          <li className="px-3 py-4 text-center text-[11px] font-mono text-neutral-500">
                            No categories yet. Click + Add above to create one.
                          </li>
                        )}
                        {(formCategory && !projectCategories.includes(formCategory)
                          ? [...projectCategories, formCategory]
                          : projectCategories
                        ).map((cat) => {
                          const isSelected = formCategory === cat;
                          const isManaged = projectCategories.includes(cat);
                          return (
                            <li
                              key={cat}
                              role="option"
                              aria-selected={isSelected}
                              className={`flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-mono transition-colors ${
                                isSelected
                                  ? 'bg-[#e61e2b]/15 text-white'
                                  : 'text-neutral-300 hover:bg-neutral-800/70 hover:text-white'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setFormCategory(cat);
                                  setCategoryMenuOpen(false);
                                  setIsAddingCategory(false);
                                  setCategoryActionError(null);
                                }}
                                className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                              >
                                <span
                                  className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                    isSelected
                                      ? 'border-[#e61e2b] bg-[#e61e2b]/20 text-[#e61e2b]'
                                      : 'border-neutral-600'
                                  }`}
                                >
                                  {isSelected && <span className="w-2 h-2 rounded-full bg-[#e61e2b]" />}
                                </span>
                                <span className="truncate">{cat}</span>
                              </button>

                              {isManaged && (
                                <button
                                  type="button"
                                  disabled={isSavingCategories}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteCategory(cat);
                                  }}
                                  title={`Delete "${cat}" category`}
                                  className="p-1.5 rounded-lg text-neutral-500 hover:text-red-400 hover:bg-red-950/50 disabled:opacity-40 cursor-pointer transition-colors shrink-0"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-mono text-neutral-300 mb-1">
                    Year
                  </label>
                  <input
                    type="text"
                    value={formYear}
                    onChange={(e) => setFormYear(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-neutral-900 border border-neutral-800 text-xs font-mono text-white focus:outline-none focus:border-[#e61e2b]"
                  />
                </div>

                <div className="flex items-center gap-3 pt-6">
                  <label className="flex items-center gap-2 text-xs font-mono text-neutral-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formFeatured}
                      onChange={(e) => setFormFeatured(e.target.checked)}
                      className="w-4 h-4 rounded bg-neutral-900 border-neutral-800 text-[#e61e2b] focus:ring-0"
                    />
                    <Star className={`w-3.5 h-3.5 ${formFeatured ? 'text-amber-400 fill-amber-400' : 'text-neutral-500'}`} />
                    <span>Featured in Showcase</span>
                  </label>
                </div>
              </div>

              {/* DESCRIPTIONS */}
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-mono text-neutral-300 mb-1">
                    Short Description (For Project Card)
                  </label>
                  <textarea
                    rows={2}
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-neutral-900 border border-neutral-800 text-xs font-mono text-white focus:outline-none focus:border-[#e61e2b]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono text-neutral-300 mb-1">
                    Full Architecture Overview (For Deep-Dive Modal)
                  </label>
                  <textarea
                    rows={3}
                    value={formFullOverview}
                    onChange={(e) => setFormFullOverview(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-neutral-900 border border-neutral-800 text-xs font-mono text-white focus:outline-none focus:border-[#e61e2b]"
                  />
                </div>
              </div>

              {/* TECH STACK & URLS */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-mono text-neutral-300 mb-1">
                    Tech Stack Tags (Comma-Separated)
                  </label>
                  <input
                    type="text"
                    value={formTechStack}
                    onChange={(e) => setFormTechStack(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-neutral-900 border border-neutral-800 text-xs font-mono text-white focus:outline-none focus:border-[#e61e2b]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono text-neutral-300 mb-1">
                    Live Demo URL (Optional)
                  </label>
                  <input
                    type="url"
                    value={formDemoUrl}
                    onChange={(e) => setFormDemoUrl(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-neutral-900 border border-neutral-800 text-xs font-mono text-white focus:outline-none focus:border-[#e61e2b]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono text-neutral-300 mb-1">
                    GitHub Repo URL (Optional)
                  </label>
                  <input
                    type="url"
                    value={formGithubUrl}
                    onChange={(e) => setFormGithubUrl(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-neutral-900 border border-neutral-800 text-xs font-mono text-white focus:outline-none focus:border-[#e61e2b]"
                  />
                </div>
              </div>

              {/* ARCHITECTURE HIGHLIGHTS */}
              <div>
                <label className="block text-xs font-mono text-neutral-300 mb-2 font-semibold">
                  Architecture Highlights (Key Innovations)
                </label>
                <div className="space-y-2 mb-2">
                  {formHighlights.map((hl, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={hl}
                        onChange={(e) => {
                          const updated = [...formHighlights];
                          updated[idx] = e.target.value;
                          setFormHighlights(updated);
                        }}
                        className="flex-1 px-3 py-1.5 rounded-lg bg-neutral-900 border border-neutral-800 text-xs font-mono text-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setFormHighlights(formHighlights.filter((_, i) => i !== idx));
                        }}
                        className="p-1.5 rounded-lg bg-neutral-800 text-neutral-400 hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newHighlightText}
                    onChange={(e) => setNewHighlightText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (newHighlightText.trim()) {
                          setFormHighlights([...formHighlights, newHighlightText.trim()]);
                          setNewHighlightText('');
                        }
                      }
                    }}
                    className="flex-1 px-3 py-1.5 rounded-lg bg-black border border-neutral-800 text-xs font-mono text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (newHighlightText.trim()) {
                        setFormHighlights([...formHighlights, newHighlightText.trim()]);
                        setNewHighlightText('');
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-neutral-800 text-neutral-200 text-xs font-mono hover:bg-neutral-700"
                  >
                    Add
                  </button>
                </div>
              </div>

              {/* MODAL FOOTER */}
              <div className="pt-4 border-t border-neutral-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  disabled={isPublishing}
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-neutral-800 text-neutral-300 hover:bg-neutral-700 text-xs font-mono cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={isPublishing}
                  className="px-6 py-2.5 rounded-xl bg-[#e61e2b] hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-mono text-xs font-bold flex items-center gap-2 shadow-lg shadow-red-600/30 transition-all cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{isPublishing ? 'Publishing...' : isCreatingNew ? 'Publish Project' : 'Save Changes'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CLOUD DIAGNOSTICS & SYNC MODAL */}
      {showCloudHelpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="relative w-full max-w-xl p-6 rounded-2xl bg-[#111115] border border-neutral-800 shadow-2xl space-y-4 text-neutral-100">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-800">
              <div className="flex items-center gap-2 text-sm font-bold font-mono text-white">
                <Database className="w-4 h-4 text-[#e61e2b]" />
                <span>Cloud Synchronization &amp; Storage Architecture</span>
              </div>
              <button
                type="button"
                onClick={() => setShowCloudHelpModal(false)}
                className="p-1.5 rounded-lg bg-neutral-800 text-neutral-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs font-mono text-neutral-300">
              <div className="p-3 rounded-xl bg-neutral-900 border border-neutral-800 flex items-center justify-between">
                <span>Firebase Project ID:</span>
                <span className="font-bold text-white">my-portfolio-website-d9419</span>
              </div>

              <div className="p-3 rounded-xl bg-neutral-900 border border-neutral-800 flex items-center justify-between">
                <span>Current Cloud Sync Status:</span>
                <span className={cloudHealth?.online ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                  {cloudHealth?.online ? 'Firestore Online & Active' : 'Hybrid Cloud Storage Active'}
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800 space-y-2">
                <div className="font-bold text-white flex items-center gap-1.5 text-xs">
                  <Info className="w-3.5 h-3.5 text-blue-400" />
                  <span>How multi-device synchronization works:</span>
                </div>
                <ul className="list-disc pl-4 space-y-1 text-neutral-400 text-[11px]">
                  <li>All published projects are stored in Cloud Firestore, server backend API, and persistent local storage.</li>
                  <li>Direct video uploads (MP4/WebM) are uploaded to permanent cloud storage with full metadata tracking.</li>
                  <li>Every visitor in Incognito mode, mobile, or laptop views the exact published projects simultaneously.</li>
                  <li>When you delete or clear projects, they are permanently removed across all devices immediately.</li>
                </ul>
              </div>

              {!cloudHealth?.online && (
                <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-600/30 text-[11px] text-amber-200/90 space-y-1.5">
                  <div className="font-bold text-amber-300 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                    <span>To activate 100% native Cloud Firestore:</span>
                  </div>
                  <p>
                    Open your Firebase Console at <span className="text-white underline">https://console.firebase.google.com/project/my-portfolio-website-d9419/firestore</span> and click <strong>&quot;Create database&quot;</strong> with database ID <strong>(default)</strong>.
                  </p>
                  <p>
                    Meanwhile, our hybrid cloud bridge automatically synchronizes all projects, videos, and photos reliably!
                  </p>
                </div>
              )}
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setShowCloudHelpModal(false)}
                className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-mono font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
