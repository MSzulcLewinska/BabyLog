import { BackHeader } from '@/components/back-header';
import { Palette } from '@/constants/theme';
import {
  addDietProduct,
  DIET_CATEGORIES,
  loadDiet,
  removeDietProduct,
  setDietStatus,
  type DietItem,
} from '@/lib/diet';
import { useLiveData } from '@/hooks/use-live-data';
import { currentUserRole } from '@/lib/storage';
import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

const CUSTOM_ICONS = ['🌟', '🍽️', '🍴', '🥜', '🧈', '🍯', '🫐'];

export default function DietScreen() {
  const loadedItems = useLiveData(loadDiet);
  // Zabezpieczenie przed duplikatami z cache/chmury — React wymaga
  // unikalnych kluczy, a dwa razy ten sam produkt psuł listę.
  const items = useMemo(() => {
    const seen = new Set<string>();
    return (loadedItems ?? []).filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }, [loadedItems]);
  const [role, setRole] = useState<'owner' | 'member' | 'observer' | null>(
    null
  );

  useEffect(() => {
    let active = true;
    void currentUserRole().then((value) => {
      if (active) setRole(value);
    });
    return () => {
      active = false;
    };
  }, []);

  const isObserver = role === 'observer';

  const [modalOpen, setModalOpen] = useState(false);
  const [modalCategory, setModalCategory] = useState(DIET_CATEGORIES[0].id);
  const [newName, setNewName] = useState('');
  const [newIcon, setNewIcon] = useState(CUSTOM_ICONS[0]);

  const byCategory = (categoryId: string) =>
    items.filter((item) => item.categoryId === categoryId);

  const blockObserver = () => {
    Alert.alert(
      'Rola obserwatora',
      'Masz rolę obserwatora — możesz przeglądać listę, ale nie możesz nic dodawać ani zmieniać. Poproś rodzica o zmianę roli.'
    );
  };

  // Zapis listy BLW idzie prosto do chmury — bez sieci kończy się błędem,
  // który wcześniej przepadał po cichu (przycisk „nic nie robił”).
  const showSaveError = () => {
    Alert.alert(
      'Nie udało się zapisać',
      'Sprawdź połączenie z internetem i spróbuj ponownie.'
    );
  };

  const toggle = (item: DietItem, status: 'given' | 'wait') => {
    if (isObserver) {
      blockObserver();
      return;
    }
    setDietStatus(item.id, status).catch(showSaveError);
  };

  const removeCustom = (item: DietItem) => {
    if (!item.custom) return;
    if (isObserver) {
      blockObserver();
      return;
    }
    Alert.alert(
      'Usunąć produkt?',
      `Usunąć „${item.name}" z listy?`,
      [
        { text: 'Anuluj', style: 'cancel' },
        {
          text: 'Usuń',
          style: 'destructive',
          onPress: () => {
            removeDietProduct(item.id).catch(showSaveError);
          },
        },
      ]
    );
  };

  const openAddModal = (categoryId: string) => {
    if (isObserver) {
      blockObserver();
      return;
    }
    setModalCategory(categoryId);
    setNewName('');
    setNewIcon(CUSTOM_ICONS[0]);
    setModalOpen(true);
  };

  const confirmAdd = () => {
    if (!newName.trim()) {
      Alert.alert('Podaj nazwę', 'Nazwa produktu jest wymagana.');
      return;
    }
    addDietProduct(modalCategory, newName, newIcon).then(
      () => setModalOpen(false),
      showSaveError
    );
  };

  const renderProduct = (item: DietItem, index = 0) => (
    <View style={styles.productRow} key={`${item.id}-${index}`}>
      <Text style={styles.productIcon}>{item.icon}</Text>
      <Text style={styles.productName}>{item.name}</Text>

      <Pressable
        onPress={() => toggle(item, 'given')}
        style={[
          styles.badge,
          item.status === 'given' && styles.badgeGiven,
        ]}
      >
        <Text
          style={[
            styles.badgeText,
            item.status === 'given' && styles.badgeTextGiven,
          ]}
        >
          ✓ Dane
        </Text>
      </Pressable>

      <Pressable
        onPress={() => toggle(item, 'wait')}
        style={[
          styles.badge,
          item.status === 'wait' && styles.badgeWait,
        ]}
      >
        <Text
          style={[
            styles.badgeText,
            item.status === 'wait' && styles.badgeTextWait,
          ]}
        >
          ⏳ Czeka
        </Text>
      </Pressable>

      {item.custom && (
        <Pressable
          hitSlop={8}
          style={styles.removeWrap}
          onPress={() => removeCustom(item)}
        >
          <Text style={styles.removeIcon}>✕</Text>
        </Pressable>
      )}
    </View>
  );

  return (
    <View style={styles.screen}>
      <BackHeader title="Dieta (BLW)" />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <View style={styles.introCard}>
          <Text style={styles.introText}>
            {isObserver
              ? 'Oznacz, które produkty dziecko już dostało (✓ Dane) i które czekają (⏳ Czeka).'
              : 'Oznacz, które produkty dziecko już dostało (✓ Dane) i które na razie czekają (⏳ Czeka). Możesz też dodać własne produkty.'}
          </Text>
        </View>

        {isObserver && (
          <View style={styles.observerBanner}>
            <Text style={styles.observerBannerText}>
              👁️ Masz rolę obserwatora — listy możesz oglądać, ale nie zmieniać.
            </Text>
          </View>
        )}

        {DIET_CATEGORIES.map((category) => (
          <View key={category.id} style={styles.section}>
            <Text style={styles.sectionTitle}>
              {category.icon} {category.name}
            </Text>
            <View style={styles.card}>
              {byCategory(category.id).map((item, index) =>
                renderProduct(item, index)
              )}
              {!isObserver && (
                <Pressable
                  style={styles.addRow}
                  onPress={() => openAddModal(category.id)}
                >
                  <Text style={styles.addRowText}>＋ Dodaj własny produkt</Text>
                </Pressable>
              )}
            </View>
          </View>
        ))}
      </ScrollView>

      <Modal
        visible={modalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setModalOpen(false)}
      >
        {/* Okienko podjeżdża nad klawiaturę, żeby pole nazwy i przyciski
            nie chowały się pod nią. */}
        <KeyboardAvoidingView style={styles.modalKeyboard} behavior="padding">
        <Pressable style={styles.modalBackdrop} onPress={() => setModalOpen(false)}>
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <Text style={styles.modalTitle}>Dodaj własny produkt</Text>

            <TextInput
              style={styles.input}
              value={newName}
              onChangeText={setNewName}
              placeholder="np. Orzechy laskowe"
              placeholderTextColor={Palette.textMuted}
              autoFocus
            />

            <View style={styles.iconRow}>
              {CUSTOM_ICONS.map((icon) => (
                <Pressable
                  key={icon}
                  style={[
                    styles.iconChoice,
                    newIcon === icon && styles.iconChoiceSelected,
                  ]}
                  onPress={() => setNewIcon(icon)}
                >
                  <Text style={styles.iconChoiceText}>{icon}</Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.modalButtons}>
              <Pressable style={styles.modalCancel} onPress={() => setModalOpen(false)}>
                <Text style={styles.modalCancelText}>Anuluj</Text>
              </Pressable>
              <Pressable style={styles.modalConfirm} onPress={confirmAdd}>
                <Text style={styles.modalConfirmText}>Dodaj</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Palette.background,
  },
  content: {
    paddingHorizontal: 18,
    paddingBottom: 32,
  },
  introCard: {
    backgroundColor: Palette.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: 14,
    marginBottom: 18,
  },
  introText: {
    fontSize: 14,
    lineHeight: 20,
    color: Palette.textSecondary,
  },
  observerBanner: {
    backgroundColor: '#FFF4E5',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#F59E0B',
    padding: 14,
    marginBottom: 18,
  },
  observerBannerText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    color: '#B45309',
  },
  section: {
    marginBottom: 18,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Palette.text,
    marginBottom: 8,
  },
  card: {
    backgroundColor: Palette.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    overflow: 'hidden',
  },
  productRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F2F0',
  },
  productIcon: {
    fontSize: 18,
    marginRight: 10,
  },
  productName: {
    flex: 1,
    fontSize: 15,
    color: Palette.text,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 10,
    marginLeft: 6,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  badgeGiven: {
    backgroundColor: Palette.greenSoft,
    borderColor: Palette.green,
  },
  badgeWait: {
    backgroundColor: '#FFF4E5',
    borderColor: '#F59E0B',
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  badgeTextGiven: {
    color: Palette.greenDark,
  },
  badgeTextWait: {
    color: '#B45309',
  },
  removeWrap: {
    marginLeft: 6,
    padding: 4,
  },
  removeIcon: {
    fontSize: 14,
    color: Palette.textMuted,
  },
  addRow: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addRowText: {
    fontSize: 14,
    fontWeight: '600',
    color: Palette.greenDark,
  },
  modalKeyboard: {
    flex: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  modalCard: {
    backgroundColor: Palette.card,
    borderRadius: 20,
    padding: 20,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: Palette.text,
    marginBottom: 14,
  },
  input: {
    backgroundColor: Palette.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Palette.border,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 15,
    color: Palette.text,
    marginBottom: 14,
  },
  iconRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 18,
  },
  iconChoice: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: Palette.background,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Palette.border,
  },
  iconChoiceSelected: {
    borderColor: Palette.green,
    backgroundColor: Palette.greenSoft,
  },
  iconChoiceText: {
    fontSize: 22,
  },
  modalButtons: {
    flexDirection: 'row',
    gap: 10,
  },
  modalCancel: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: Palette.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    fontSize: 15,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  modalConfirm: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: Palette.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalConfirmText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});