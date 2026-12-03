import type { CategoryEntity } from '../entities/index.js';
import type { TransactionType } from '../enums/domain.enums.js';

export interface CategorySuggestion {
  suggestedCategory: string | null;
  suggestedCategoryId: string | null;
}

const KEYWORD_RULES: ReadonlyArray<{
  canonicalNames: string[];
  keywords: string[];
}> = [
  {
    canonicalNames: ['mascotas', 'pets'],
    keywords: [
      'veterinaria',
      'vet',
      'mascota',
      'mascotas',
      'pet',
      'petshop',
      'agroveterinaria',
      'croquetas',
      'perro',
      'gato',
    ],
  },
  {
    canonicalNames: ['salud', 'health', 'farmacia', 'medicina'],
    keywords: [
      'farmacia',
      'kielsa',
      'saba',
      'cruz verde',
      'hospital',
      'clinica',
      'laboratorio',
      'medico',
      'salud',
      'odontolog',
      'optica',
    ],
  },
  {
    canonicalNames: ['transporte', 'transport', 'combustible', 'gasolina'],
    keywords: [
      'gasolinera',
      'puma',
      'uno',
      'texaco',
      'esso',
      'petronic',
      'combustible',
      'uber',
      'indrive',
      'taxi',
      'ray',
      'peaje',
      'taller',
      'llantas',
      'repuesto',
    ],
  },
  {
    canonicalNames: ['comida', 'alimentacion', 'alimentos', 'restaurantes', 'supermercado'],
    keywords: [
      'la colonia',
      'colonia',
      'pricesmart',
      'walmart',
      'pali',
      'maxi pali',
      'la union',
      'supermercado',
      'super express',
      'am pm',
      'ampm',
      'restaurante',
      'cafe',
      'cafeteria',
      'panaderia',
      'pizza',
      'burger',
      'pollo',
      'tip top',
      'comida',
      'pedidosya',
      'hugo',
    ],
  },
  {
    canonicalNames: ['hogar', 'casa', 'servicios', 'utilities'],
    keywords: [
      'disnorte',
      'dissur',
      'enacal',
      'claro',
      'tigo',
      'sinergia',
      'ferreteria',
      'sinsa',
      'fetesa',
      'alquiler',
      'condominio',
      'internet',
      'energia',
      'agua',
    ],
  },
  {
    canonicalNames: ['deudas', 'tarjetas', 'debt'],
    keywords: ['pago tarjeta', 'abono tarjeta', 'cuota', 'prestamo', 'financiamiento'],
  },
  {
    canonicalNames: ['salario', 'ingresos', 'income'],
    keywords: ['planilla', 'salario', 'nomina', 'honorarios', 'quincena', 'deposito'],
  },
];

export function normalizeMatchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export class CategoryMatcherService {
  public static suggestCategory(
    merchantOrText: string | null,
    categories: ReadonlyArray<CategoryEntity>,
    txType: TransactionType = 'EXPENSE',
  ): CategorySuggestion {
    if (!merchantOrText || !merchantOrText.trim()) {
      return { suggestedCategory: null, suggestedCategoryId: null };
    }

    const normalizedInput = normalizeMatchText(merchantOrText);

    // 1. Direct match against user's category names
    for (const category of categories) {
      const catNorm = normalizeMatchText(category.name);
      if (catNorm && normalizedInput.includes(catNorm)) {
        return {
          suggestedCategory: category.name,
          suggestedCategoryId: category.id,
        };
      }
    }

    // 2. Keyword dictionary match mapped onto user's categories
    for (const rule of KEYWORD_RULES) {
      const matchedKeyword = rule.keywords.some((kw) => normalizedInput.includes(kw));
      if (!matchedKeyword) {
        continue;
      }

      const matchingCategory = categories.find((cat) => {
        const catNorm = normalizeMatchText(cat.name);
        return rule.canonicalNames.some(
          (canonical) => catNorm === canonical || catNorm.includes(canonical),
        );
      });

      if (matchingCategory) {
        return {
          suggestedCategory: matchingCategory.name,
          suggestedCategoryId: matchingCategory.id,
        };
      }

      // Fallback canonical label even if user deleted that default category
      if (txType === 'EXPENSE' || txType === 'INCOME' || txType === 'CREDIT_CARD_PAYMENT') {
        const label = rule.canonicalNames[0]!;
        return {
          suggestedCategory: label.charAt(0).toUpperCase() + label.slice(1),
          suggestedCategoryId: null,
        };
      }
    }

    return { suggestedCategory: null, suggestedCategoryId: null };
  }
}
