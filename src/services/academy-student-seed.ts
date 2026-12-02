import { eq, sql } from 'drizzle-orm';
import { db, getPgPool } from '../db/index.ts';
import {
  academyCategories,
  academyFlashcards,
  academyLessons,
  academyModules,
  academyPracticeQuestions,
  academySubjects,
} from '../db/schema.ts';

export interface StudentSubjectSeed {
  slug: string;
  title: string;
  description: string;
  iconName: string;
  accentColor: string;
  displayOrder: number;
  categories: Array<{
    slug: string;
    title: string;
    description: string;
    displayOrder: number;
  }>;
}

export interface StudentTopicSeed {
  slug: string;
  subjectSlug: string;
  categorySlug: string;
  moduleNumber: number;
  title: string;
  description: string;
  difficulty: 'BASIC' | 'INTERMEDIATE' | 'ADVANCED';
  estimatedMinutes: number;
  displayOrder: number;
  diagramType:
    | 'equation_steps'
    | 'geometry'
    | 'geography_capitals'
    | 'periodic_table'
    | 'timeline'
    | 'grammar_table'
    | 'web_code'
    | 'none';
  keyFacts: Array<{ title: string; detail: string }>;
  solvedExamples: Array<{
    title: string;
    problem: string;
    steps: string[];
    answer: string;
  }>;
  resources: Array<{ title: string; kind: string; description: string }>;
  lessons: Array<{
    slug: string;
    title: string;
    summary: string;
    estimatedMinutes: number;
    displayOrder: number;
    contentMarkdown: string;
    examples: Array<{ title: string; scenario: string; steps: string[] }>;
    glossary: Array<{ term: string; definition: string }>;
    reviewQuestions: Array<{ question: string; keyAnswer: string }>;
  }>;
  flashcards: Array<{
    slug: string;
    frontText: string;
    backText: string;
    hint?: string;
    categoryTag: string;
    difficulty: 'BASIC' | 'INTERMEDIATE' | 'ADVANCED';
  }>;
  questions: Array<{
    slug: string;
    questionType: 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE' | 'TRUE_FALSE';
    difficulty: 'BASIC' | 'INTERMEDIATE' | 'ADVANCED';
    questionMode: 'TEST' | 'QUICK' | 'PRACTICE';
    prompt: string;
    scenarioContext?: string;
    options: Array<{ id: string; text: string }>;
    correctOptionIds: string[];
    explanation: string;
    stepByStepSolution?: string;
  }>;
}

export const STUDENT_SUBJECTS_SEED: StudentSubjectSeed[] = [
  {
    slug: 'matematicas',
    title: 'Matemáticas',
    description: 'Álgebra paso a paso, geometría visual, proporcionalidad y cálculo aplicado.',
    iconName: 'Calculator',
    accentColor: '#2563EB',
    displayOrder: 1,
    categories: [
      {
        slug: 'algebra',
        title: 'Álgebra y Ecuaciones',
        description: 'Ecuaciones de primer y segundo grado, despejes y sistemas.',
        displayOrder: 1,
      },
      {
        slug: 'geometria',
        title: 'Geometría y Trigonometría',
        description: 'Áreas, perímetros, volúmenes y Teorema de Pitágoras.',
        displayOrder: 2,
      },
      {
        slug: 'aritmetica-proporcionalidad',
        title: 'Porcentajes y Proporcionalidad',
        description: 'Regla de tres directa/inversa, porcentajes y variaciones.',
        displayOrder: 3,
      },
    ],
  },
  {
    slug: 'geografia',
    title: 'Geografía',
    description: 'Países, capitales del mundo, comunidades autónomas, ríos y relieve.',
    iconName: 'Globe2',
    accentColor: '#059669',
    displayOrder: 2,
    categories: [
      {
        slug: 'geografia-politica-mundo',
        title: 'Países y Capitales del Mundo',
        description: 'Capitales de Europa, América, Asia, África y Oceanía.',
        displayOrder: 1,
      },
      {
        slug: 'geografia-espana',
        title: 'Geografía de España',
        description: 'Comunidades autónomas, capitales autonómicas y relieve peninsular.',
        displayOrder: 2,
      },
    ],
  },
  {
    slug: 'historia',
    title: 'Historia',
    description: 'Grandes etapas de la historia universal, cronología y procesos contemporáneos.',
    iconName: 'Landmark',
    accentColor: '#D97706',
    displayOrder: 3,
    categories: [
      {
        slug: 'historia-universal',
        title: 'Edades de la Historia Universal',
        description: 'De la Antigüedad clásica a las revoluciones moderna y contemporánea.',
        displayOrder: 1,
      },
      {
        slug: 'historia-contemporanea',
        title: 'Siglos XIX y XX',
        description: 'Revolución Industrial, guerras mundiales y mundo actual.',
        displayOrder: 2,
      },
    ],
  },
  {
    slug: 'ciencias',
    title: 'Ciencias',
    description: 'Química, Tabla Periódica, biología celular y leyes fundamentales de la física.',
    iconName: 'Atom',
    accentColor: '#7C3AED',
    displayOrder: 4,
    categories: [
      {
        slug: 'quimica',
        title: 'Química y Tabla Periódica',
        description: 'Elementos químicos, símbolos, número atómico y enlaces.',
        displayOrder: 1,
      },
      {
        slug: 'biologia',
        title: 'Biología y Vida',
        description: 'La célula, orgánulos, fotosíntesis y genética básica.',
        displayOrder: 2,
      },
      {
        slug: 'fisica',
        title: 'Física y Movimiento',
        description: 'Leyes de Newton, cinemática y energía mecánica.',
        displayOrder: 3,
      },
    ],
  },
  {
    slug: 'idiomas',
    title: 'Idiomas',
    description: 'Gramática inglesa esencial, verbos irregulares y tiempos verbales en contexto.',
    iconName: 'Languages',
    accentColor: '#DB2777',
    displayOrder: 5,
    categories: [
      {
        slug: 'ingles-verbos',
        title: 'Inglés: Verbos Irregulares',
        description: 'Infinitivo, Past Simple y Past Participle de los verbos clave.',
        displayOrder: 1,
      },
      {
        slug: 'ingles-gramatica',
        title: 'Inglés: Tiempos Verbales',
        description: 'Uso práctico de Present Simple/Continuous, Past y Present Perfect.',
        displayOrder: 2,
      },
    ],
  },
  {
    slug: 'tecnologia',
    title: 'Tecnología e informática',
    description: 'Desarrollo web con HTML/CSS, lógica de programación y fundamentos digitales.',
    iconName: 'Code2',
    accentColor: '#0284C7',
    displayOrder: 6,
    categories: [
      {
        slug: 'desarrollo-web',
        title: 'HTML y CSS Moderno',
        description: 'Estructura semántica, modelo de caja y diseño adaptable.',
        displayOrder: 1,
      },
      {
        slug: 'programacion-logica',
        title: 'Lógica y JavaScript',
        description: 'Variables, condicionales, bucles, funciones y estructuras de datos.',
        displayOrder: 2,
      },
    ],
  },
];

export const STUDENT_TOPICS_SEED: StudentTopicSeed[] = [
  // ==================== MATEMÁTICAS ====================
  {
    slug: 'ecuaciones-primer-grado',
    subjectSlug: 'matematicas',
    categorySlug: 'algebra',
    moduleNumber: 101,
    title: 'Ecuaciones de primer grado',
    description:
      'Aprende a despejar la incógnita x paso a paso manteniendo el equilibrio de la igualdad y comprueba siempre tu resultado.',
    difficulty: 'BASIC',
    estimatedMinutes: 18,
    displayOrder: 1,
    diagramType: 'equation_steps',
    keyFacts: [
      { title: 'Forma general', detail: 'ax + b = c, con a ≠ 0. La incógnita x tiene exponente 1.' },
      { title: 'Regla de la balanza', detail: 'Lo que sumas, restas, multiplicas o divides en un miembro debes hacerlo igual en el otro.' },
      { title: 'Propiedad distributiva', detail: 'Si hay paréntesis como 2(x + 3), multiplica primero: 2x + 6.' },
      { title: 'Comprobación final', detail: 'Sustituye el valor hallado de x en la ecuación original para confirmar la igualdad.' },
    ],
    solvedExamples: [
      {
        title: 'Ecuación básica con dos pasos',
        problem: '3x - 5 = 16',
        steps: [
          'Suma 5 en ambos lados para aislar el término con x: 3x = 16 + 5',
          'Opera el miembro derecho: 3x = 21',
          'Divide ambos lados entre 3: x = 21 / 3',
          'Comprobación: 3(7) - 5 = 21 - 5 = 16 ✓',
        ],
        answer: 'x = 7',
      },
      {
        title: 'Ecuación con paréntesis e incógnita a ambos lados',
        problem: '2(x + 4) = x + 13',
        steps: [
          'Aplica la distributiva en el lado izquierdo: 2x + 8 = x + 13',
          'Resta x en ambos miembros: 2x - x + 8 = 13 → x + 8 = 13',
          'Resta 8 en ambos miembros: x = 13 - 8',
          'Comprobación: 2(5 + 4) = 18 y 5 + 13 = 18 ✓',
        ],
        answer: 'x = 5',
      },
    ],
    resources: [
      { title: 'Esquema de orden de operaciones inversas', kind: 'GUÍA', description: 'Primero paréntesis, luego agrupar términos semejantes y por último despejar el coeficiente.' },
    ],
    lessons: [
      {
        slug: 'ecuaciones-1g-fundamentos',
        title: 'Método de la balanza y transposición de términos',
        summary: 'Comprende por qué cambiar de miembro invierte la operación y cómo evitar errores de signo.',
        estimatedMinutes: 10,
        displayOrder: 1,
        contentMarkdown:
          'Una **ecuación de primer grado** es una igualdad algebraica donde la incógnita aparece elevada a 1.\n\n### Pasos recomendados para resolver cualquier ecuación lineal\n1. **Elimina paréntesis** aplicando la propiedad distributiva (cuidado con el signo negativo delante de un paréntesis).\n2. **Elimina denominadores** si existen multiplicando toda la ecuación por el mínimo común múltiplo (m.c.m.).\n3. **Agrupa términos**: lleva los términos con `x` a un miembro y los números independientes al otro.\n4. **Reduce términos semejantes** hasta llegar a `ax = b`.\n5. **Despeja `x`**: divide `b / a` y comprueba en el enunciado original.',
        examples: [
          {
            title: 'Cuidado con el signo menos ante paréntesis',
            scenario: 'Resolver 5x - (2x - 4) = 13',
            steps: ['El menos cambia todos los signos interiores: 5x - 2x + 4 = 13', 'Reduce: 3x + 4 = 13 → 3x = 9 → x = 3'],
          },
        ],
        glossary: [
          { term: 'Incógnita', definition: 'Valor desconocido representado normalmente por x, y o z.' },
          { term: 'Coeficiente', definition: 'Número que multiplica directamente a la incógnita.' },
        ],
        reviewQuestions: [
          { question: 'Si tienes -2x = 10, ¿por qué número divides ambos lados?', keyAnswer: 'Entre -2, obteniendo x = -5 (no se cambia el signo del divisor).' },
        ],
      },
    ],
    flashcards: [
      { slug: 'fc-mat1-1', frontText: '¿Cuál es el objetivo al resolver una ecuación lineal?', backText: 'Encontrar el valor de x que hace verdadera la igualdad en ambos miembros.', categoryTag: 'Concepto', difficulty: 'BASIC' },
      { slug: 'fc-mat1-2', frontText: 'Si 4x = 28, ¿cuánto vale x?', backText: 'x = 7 (28 / 4)', hint: 'Divide ambos lados entre 4', categoryTag: 'Cálculo rápido', difficulty: 'BASIC' },
      { slug: 'fc-mat1-3', frontText: '¿Cómo se desarrolla -(3x - 7)?', backText: '-3x + 7 (el signo negativo invierte los signos internos)', categoryTag: 'Signos', difficulty: 'INTERMEDIATE' },
      { slug: 'fc-mat1-4', frontText: 'Si tras reducir obtienes 0x = 5, ¿cuántas soluciones hay?', backText: 'Ninguna solución (ecuación incompatible).', categoryTag: 'Casos especiales', difficulty: 'ADVANCED' },
    ],
    questions: [
      {
        slug: 'q-mat1-1',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'BASIC',
        questionMode: 'TEST',
        prompt: 'Resuelve la ecuación: 4x - 7 = 21',
        options: [
          { id: 'a', text: 'x = 5' },
          { id: 'b', text: 'x = 7' },
          { id: 'c', text: 'x = 3,5' },
          { id: 'd', text: 'x = 14' },
        ],
        correctOptionIds: ['b'],
        explanation: 'Sumando 7 a ambos lados queda 4x = 28. Dividiendo entre 4 resulta x = 7.',
        stepByStepSolution: '4x - 7 = 21 → 4x = 21 + 7 → 4x = 28 → x = 28/4 = 7.',
      },
      {
        slug: 'q-mat1-2',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'INTERMEDIATE',
        questionMode: 'PRACTICE',
        prompt: '¿Cuál es la solución de 3(x - 2) = x + 6?',
        options: [
          { id: 'a', text: 'x = 4' },
          { id: 'b', text: 'x = 6' },
          { id: 'c', text: 'x = 2' },
          { id: 'd', text: 'x = 0' },
        ],
        correctOptionIds: ['b'],
        explanation: '3x - 6 = x + 6 → 2x = 12 → x = 6.',
        stepByStepSolution: '1) 3x - 6 = x + 6. 2) 3x - x = 6 + 6. 3) 2x = 12 → x = 6.',
      },
      {
        slug: 'q-mat1-3',
        questionType: 'TRUE_FALSE',
        difficulty: 'BASIC',
        questionMode: 'QUICK',
        prompt: 'El valor x = -3 es solución de la ecuación 2x + 9 = 3.',
        options: [
          { id: 't', text: 'Verdadero' },
          { id: 'f', text: 'Falso' },
        ],
        correctOptionIds: ['t'],
        explanation: '2(-3) + 9 = -6 + 9 = 3, por tanto sí cumple la igualdad.',
      },
      {
        slug: 'q-mat1-4',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'INTERMEDIATE',
        questionMode: 'QUICK',
        prompt: 'Despeja x en: 5x + 12 = 2x - 3',
        options: [
          { id: 'a', text: 'x = -5' },
          { id: 'b', text: 'x = 5' },
          { id: 'c', text: 'x = -3' },
          { id: 'd', text: 'x = 3' },
        ],
        correctOptionIds: ['a'],
        explanation: '5x - 2x = -3 - 12 → 3x = -15 → x = -5.',
      },
    ],
  },
  {
    slug: 'ecuaciones-segundo-grado',
    subjectSlug: 'matematicas',
    categorySlug: 'algebra',
    moduleNumber: 102,
    title: 'Ecuaciones de segundo grado',
    description: 'Domina la fórmula general, el discriminante y las ecuaciones cuadráticas incompletas.',
    difficulty: 'INTERMEDIATE',
    estimatedMinutes: 22,
    displayOrder: 2,
    diagramType: 'equation_steps',
    keyFacts: [
      { title: 'Forma estándar', detail: 'ax² + bx + c = 0, con a ≠ 0.' },
      { title: 'Fórmula general', detail: 'x = (-b ± √(b² - 4ac)) / (2a).' },
      { title: 'Discriminante Δ = b² - 4ac', detail: 'Si Δ > 0 hay 2 soluciones reales; si Δ = 0 hay 1 solución doble; si Δ < 0 no tiene soluciones reales.' },
    ],
    solvedExamples: [
      {
        title: 'Cuadrática completa con dos raíces',
        problem: 'x² - 5x + 6 = 0',
        steps: [
          'Identifica coeficientes: a = 1, b = -5, c = 6',
          'Calcula el discriminante: Δ = (-5)² - 4(1)(6) = 25 - 24 = 1',
          'Aplica la fórmula: x = (5 ± √1) / 2 = (5 ± 1) / 2',
          'Soluciones: x₁ = 6/2 = 3 y x₂ = 4/2 = 2',
        ],
        answer: 'x₁ = 3, x₂ = 2',
      },
    ],
    resources: [],
    lessons: [
      {
        slug: 'ecuaciones-2g-formula-discriminante',
        title: 'Fórmula general y análisis del discriminante',
        summary: 'Cómo identificar a, b y c correctamente y distinguir ecuaciones completas e incompletas.',
        estimatedMinutes: 12,
        displayOrder: 1,
        contentMarkdown:
          'Una **ecuación cuadrática** tiene forma `ax² + bx + c = 0`.\n\n### Casos incompletos más rápidos\n- Si `b = 0`: despeja `x² = -c/a` y toma `±√`.\n- Si `c = 0`: saca factor común `x(ax + b) = 0`, dando `x = 0` y `x = -b/a`.\n\n### Caso completo\nUsa `x = (-b ± √(b² - 4ac)) / (2a)`. Recuerda que si `b` es negativo, `-b` pasa a positivo.',
        examples: [
          {
            title: 'Incompleta sin término independiente',
            scenario: 'Resolver 2x² - 8x = 0',
            steps: ['Factor común 2x: 2x(x - 4) = 0', 'Igualas cada factor a cero: x₁ = 0, x₂ = 4'],
          },
        ],
        glossary: [
          { term: 'Discriminante (Δ)', definition: 'Expresión b² - 4ac que determina cuántas soluciones reales tiene la ecuación.' },
        ],
        reviewQuestions: [
          { question: 'Si Δ = 0 en x² - 6x + 9 = 0, ¿cuántas soluciones reales distintas existen?', keyAnswer: 'Una solución real doble: x = 3.' },
        ],
      },
    ],
    flashcards: [
      { slug: 'fc-mat2-1', frontText: '¿Cuál es el discriminante Δ de ax² + bx + c = 0?', backText: 'Δ = b² - 4ac', categoryTag: 'Fórmula', difficulty: 'BASIC' },
      { slug: 'fc-mat2-2', frontText: '¿Qué ocurre si Δ < 0?', backText: 'La ecuación no tiene soluciones en los números reales.', categoryTag: 'Discriminante', difficulty: 'BASIC' },
      { slug: 'fc-mat2-3', frontText: 'Soluciones de x² - 9 = 0', backText: 'x = 3 y x = -3', categoryTag: 'Incompleta', difficulty: 'BASIC' },
    ],
    questions: [
      {
        slug: 'q-mat2-1',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'INTERMEDIATE',
        questionMode: 'TEST',
        prompt: '¿Cuáles son las soluciones de x² - 7x + 12 = 0?',
        options: [
          { id: 'a', text: 'x = 2 y x = 6' },
          { id: 'b', text: 'x = 3 y x = 4' },
          { id: 'c', text: 'x = -3 y x = -4' },
          { id: 'd', text: 'x = 1 y x = 12' },
        ],
        correctOptionIds: ['b'],
        explanation: 'Δ = 49 - 48 = 1; x = (7 ± 1)/2 → x₁ = 4, x₂ = 3.',
      },
      {
        slug: 'q-mat2-2',
        questionType: 'TRUE_FALSE',
        difficulty: 'BASIC',
        questionMode: 'QUICK',
        prompt: 'Si el discriminante b² - 4ac es negativo, la ecuación cuadrática tiene dos soluciones reales.',
        options: [
          { id: 't', text: 'Verdadero' },
          { id: 'f', text: 'Falso' },
        ],
        correctOptionIds: ['f'],
        explanation: 'No existe raíz cuadrada real de un número negativo, por lo que no hay soluciones reales.',
      },
    ],
  },
  {
    slug: 'geometria-pitagoras-areas',
    subjectSlug: 'matematicas',
    categorySlug: 'geometria',
    moduleNumber: 103,
    title: 'Teorema de Pitágoras y áreas planas',
    description: 'Calcula hipotenusas, catetos, perímetros y áreas de triángulos, rectángulos y círculos con diagramas visuales.',
    difficulty: 'BASIC',
    estimatedMinutes: 20,
    displayOrder: 3,
    diagramType: 'geometry',
    keyFacts: [
      { title: 'Teorema de Pitágoras', detail: 'En todo triángulo rectángulo: c² = a² + b², donde c es la hipotenusa (lado opuesto al ángulo de 90°).' },
      { title: 'Área del triángulo', detail: 'A = (base × altura) / 2.' },
      { title: 'Círculo y circunferencia', detail: 'Área = π · r² y Longitud = 2 · π · r (con π ≈ 3,1416).' },
    ],
    solvedExamples: [
      {
        title: 'Hallar la hipotenusa',
        problem: 'Triángulo rectángulo con catetos a = 6 cm y b = 8 cm.',
        steps: [
          'Aplica c² = a² + b² → c² = 6² + 8²',
          'Suma los cuadrados: c² = 36 + 64 = 100',
          'Extrae la raíz positiva: c = √100 = 10 cm',
        ],
        answer: 'Hipotenusa c = 10 cm',
      },
    ],
    resources: [],
    lessons: [
      {
        slug: 'geometria-pitagoras-leccion',
        title: 'Triángulos rectángulos y figuras planas esenciales',
        summary: 'Cómo identificar catetos e hipotenusa y calcular superficies sin confundir perímetro con área.',
        estimatedMinutes: 10,
        displayOrder: 1,
        contentMarkdown:
          'El **Teorema de Pitágoras** relaciona los tres lados de cualquier triángulo rectángulo: el cuadrado de la hipotenusa (`c`) es igual a la suma de los cuadrados de los catetos (`a` y `b`).\n\n### Despejes útiles\n- Para hallar la hipotenusa: `c = √(a² + b²)`\n- Para hallar un cateto: `a = √(c² - b²)`\n\n### Ternas pitagóricas frecuentes\n`(3, 4, 5)`, `(6, 8, 10)`, `(5, 12, 13)`.',
        examples: [
          {
            title: 'Calcular un cateto',
            scenario: 'Hipotenusa c = 13 m y cateto b = 5 m.',
            steps: ['a = √(13² - 5²) = √(169 - 25) = √144 = 12 m'],
          },
        ],
        glossary: [
          { term: 'Hipotenusa', definition: 'Lado mayor de un triángulo rectángulo, siempre opuesto al ángulo recto de 90°.' },
          { term: 'Perímetro', definition: 'Suma total de las longitudes del contorno de una figura.' },
        ],
        reviewQuestions: [
          { question: '¿Cuál es el área de un triángulo de base 10 cm y altura 6 cm?', keyAnswer: '30 cm², porque (10 × 6) / 2 = 30.' },
        ],
      },
    ],
    flashcards: [
      { slug: 'fc-geo-1', frontText: 'Fórmula del Teorema de Pitágoras', backText: 'c² = a² + b² (solo en triángulos rectángulos)', categoryTag: 'Pitágoras', difficulty: 'BASIC' },
      { slug: 'fc-geo-2', frontText: 'Área de un círculo de radio r', backText: 'A = π · r²', categoryTag: 'Círculo', difficulty: 'BASIC' },
      { slug: 'fc-geo-3', frontText: 'Longitud de una circunferencia de radio r', backText: 'L = 2 · π · r', categoryTag: 'Círculo', difficulty: 'BASIC' },
      { slug: 'fc-geo-4', frontText: 'Terna pitagórica más clásica', backText: '3, 4 y 5 (porque 3² + 4² = 9 + 16 = 25 = 5²)', categoryTag: 'Pitágoras', difficulty: 'BASIC' },
    ],
    questions: [
      {
        slug: 'q-geo-1',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'BASIC',
        questionMode: 'TEST',
        prompt: 'Si los catetos de un triángulo rectángulo miden 5 cm y 12 cm, ¿cuánto mide su hipotenusa?',
        options: [
          { id: 'a', text: '13 cm' },
          { id: 'b', text: '17 cm' },
          { id: 'c', text: '14 cm' },
          { id: 'd', text: '15 cm' },
        ],
        correctOptionIds: ['a'],
        explanation: '5² + 12² = 25 + 144 = 169, y √169 = 13 cm.',
      },
      {
        slug: 'q-geo-2',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'BASIC',
        questionMode: 'QUICK',
        prompt: '¿Cuál es el área de un rectángulo de 9 m de base y 4 m de altura?',
        options: [
          { id: 'a', text: '26 m²' },
          { id: 'b', text: '36 m²' },
          { id: 'c', text: '18 m²' },
          { id: 'd', text: '13 m²' },
        ],
        correctOptionIds: ['b'],
        explanation: 'Área del rectángulo = base × altura = 9 × 4 = 36 m² (26 m es el perímetro).',
      },
    ],
  },
  {
    slug: 'porcentajes-regla-de-tres',
    subjectSlug: 'matematicas',
    categorySlug: 'aritmetica-proporcionalidad',
    moduleNumber: 104,
    title: 'Porcentajes y regla de tres',
    description: 'Calcula descuentos, aumentos porcentuales y magnitudes directa o inversamente proporcionales.',
    difficulty: 'BASIC',
    estimatedMinutes: 15,
    displayOrder: 4,
    diagramType: 'equation_steps',
    keyFacts: [
      { title: 'Definición de porcentaje', detail: 'El p % de una cantidad C es (p / 100) × C.' },
      { title: 'Índice de variación', detail: 'Para aumentar un 20 %, multiplica por 1,20. Para descontar un 20 %, multiplica por 0,80.' },
      { title: 'Proporcionalidad inversa', detail: 'Si al duplicar una magnitud la otra se reduce a la mitad (ej. velocidad y tiempo), se multiplica en línea y se divide entre el tercer dato.' },
    ],
    solvedExamples: [
      {
        title: 'Descuento del 15 % sobre 80 €',
        problem: 'Un libro cuesta 80 € y tiene un 15 % de descuento. ¿Cuánto cuesta al final?',
        steps: [
          'Calcula el índice restante: 100 % - 15 % = 85 % = 0,85',
          'Multiplica: 80 × 0,85 = 68 €',
        ],
        answer: '68 €',
      },
    ],
    resources: [],
    lessons: [
      {
        slug: 'porcentajes-leccion-1',
        title: 'Porcentajes encadenados y proporcionalidad',
        summary: 'Diferencia proporcionalidad directa de inversa y aplica índices de variación sin errores.',
        estimatedMinutes: 9,
        displayOrder: 1,
        contentMarkdown:
          'Un error muy común es sumar o restar porcentajes aplicados sucesivamente como si actuaran sobre la misma base. Si un precio sube un **10 %** (`× 1,10`) y luego baja un **10 %** (`× 0,90`), el resultado es `1,10 × 0,90 = 0,99` (baja un 1 % respecto al inicial).\n\n### Regla de tres\n- **Directa** (más cantidad → más coste): producto en cruz.\n- **Inversa** (más obreros → menos días): producto en paralelo (`a · b = c · x`).',
        examples: [],
        glossary: [
          { term: 'Magnitud inversamente proporcional', definition: 'Dos magnitudes cuyo producto es constante: si una crece, la otra disminuye en la misma proporción.' },
        ],
        reviewQuestions: [
          { question: 'Si 4 grifos llenan un depósito en 6 horas, ¿cuánto tardan 8 grifos iguales?', keyAnswer: '3 horas (proporcionalidad inversa: 4 × 6 / 8 = 3).' },
        ],
      },
    ],
    flashcards: [
      { slug: 'fc-porc-1', frontText: 'Factor multiplicador para subir un 21 % (ej. IVA)', backText: '× 1,21', categoryTag: 'Variación', difficulty: 'BASIC' },
      { slug: 'fc-porc-2', frontText: '¿Cuánto es el 25 % de 240?', backText: '60 (la cuarta parte de 240)', categoryTag: 'Cálculo rápido', difficulty: 'BASIC' },
    ],
    questions: [
      {
        slug: 'q-porc-1',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'BASIC',
        questionMode: 'TEST',
        prompt: 'Una mochila de 50 € tiene un descuento del 20 %. ¿Cuál es su precio final?',
        options: [
          { id: 'a', text: '30 €' },
          { id: 'b', text: '40 €' },
          { id: 'c', text: '45 €' },
          { id: 'd', text: '35 €' },
        ],
        correctOptionIds: ['b'],
        explanation: 'El 20 % de 50 es 10 €; 50 - 10 = 40 € (o 50 × 0,80 = 40 €).',
      },
      {
        slug: 'q-porc-2',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'INTERMEDIATE',
        questionMode: 'PRACTICE',
        prompt: 'Si 3 impresoras tardan 12 minutos en imprimir un lote, ¿cuánto tardarán 6 impresoras iguales?',
        options: [
          { id: 'a', text: '24 minutos' },
          { id: 'b', text: '6 minutos' },
          { id: 'c', text: '4 minutos' },
          { id: 'd', text: '9 minutos' },
        ],
        correctOptionIds: ['b'],
        explanation: 'A doble número de impresoras, mitad de tiempo (proporcionalidad inversa): (3 × 12) / 6 = 6 minutos.',
      },
    ],
  },

  // ==================== GEOGRAFÍA ====================
  {
    slug: 'capitales-paises-mundo',
    subjectSlug: 'geografia',
    categorySlug: 'geografia-politica-mundo',
    moduleNumber: 201,
    title: 'Países y capitales del mundo',
    description: 'Memoriza con flashcards y tests las capitales oficiales de Europa, América, Asia y África sin confundir ciudades famosas con capitales.',
    difficulty: 'BASIC',
    estimatedMinutes: 20,
    displayOrder: 5,
    diagramType: 'geography_capitals',
    keyFacts: [
      { title: 'Capitales que suelen confundirse', detail: 'Australia → Canberra (no Sídney); Canadá → Ottawa (no Toronto); Brasil → Brasilia (no Río de Janeiro); Suiza → Berna (de facto, no Zúrich); Turquía → Ankara (no Estambul).' },
      { title: 'Unión Europea clave', detail: 'Francia → París · Alemania → Berlín · Italia → Roma · Portugal → Lisboa · España → Madrid · Países Bajos → Ámsterdam · Bélgica → Bruselas.' },
      { title: 'América y Asia', detail: 'EE. UU. → Washington D. C. · México → Ciudad de México · Argentina → Buenos Aires · Colombia → Bogotá · Perú → Lima · Japón → Tokio · Corea del Sur → Seúl.' },
    ],
    solvedExamples: [
      {
        title: 'Regla para no caer en trampas clásicas',
        problem: '¿Por qué Sídney, Nueva York o Estambul no son las capitales de sus países?',
        steps: [
          'En varios países la ciudad más poblada o financiera es distinta de la sede administrativa o capital federal.',
          'Australia eligió Canberra (entre Sídney y Melbourne); EE. UU. eligió Washington D. C.; Turquía trasladó la capital a Ankara en 1923.',
        ],
        answer: 'Distingue siempre metrópoli económica de capital política.',
      },
    ],
    resources: [],
    lessons: [
      {
        slug: 'geografia-capitales-leccion',
        title: 'Mapa mental de capitales por continente',
        summary: 'Repaso estructurado de Europa, América, Asia, África y Oceanía.',
        estimatedMinutes: 10,
        displayOrder: 1,
        contentMarkdown:
          'Estudiar las capitales agrupadas por continente mejora la retención mucho más que en listas desordenadas.\n\n### Europa Occidental y Central\n- **Francia**: París | **Alemania**: Berlín | **Italia**: Roma | **Portugal**: Lisboa\n- **Reino Unido**: Londres | **Irlanda**: Dublín | **Austria**: Viena | **Polonia**: Varsovia\n\n### América\n- **Canadá**: Ottawa | **Estados Unidos**: Washington D. C. | **México**: Ciudad de México\n- **Colombia**: Bogotá | **Perú**: Lima | **Chile**: Santiago | **Argentina**: Buenos Aires | **Brasil**: Brasilia\n\n### Asia y Oceanía\n- **Japón**: Tokio | **China**: Pekín | **India**: Nueva Delhi | **Australia**: Canberra | **Nueva Zelanda**: Wellington',
        examples: [],
        glossary: [
          { term: 'Capital federal', definition: 'Sede del gobierno central en un Estado organizado en estados o provincias federadas (ej. Brasilia, Ottawa, Washington D. C.).' },
        ],
        reviewQuestions: [
          { question: '¿Cuál es la capital de Australia?', keyAnswer: 'Canberra.' },
        ],
      },
    ],
    flashcards: [
      { slug: 'fc-cap-francia', frontText: 'Capital de Francia', backText: 'París', categoryTag: 'Europa', difficulty: 'BASIC' },
      { slug: 'fc-cap-alemania', frontText: 'Capital de Alemania', backText: 'Berlín', categoryTag: 'Europa', difficulty: 'BASIC' },
      { slug: 'fc-cap-italia', frontText: 'Capital de Italia', backText: 'Roma', categoryTag: 'Europa', difficulty: 'BASIC' },
      { slug: 'fc-cap-portugal', frontText: 'Capital de Portugal', backText: 'Lisboa', categoryTag: 'Europa', difficulty: 'BASIC' },
      { slug: 'fc-cap-australia', frontText: 'Capital de Australia', backText: 'Canberra', hint: 'No es Sídney ni Melbourne', categoryTag: 'Oceanía', difficulty: 'INTERMEDIATE' },
      { slug: 'fc-cap-canada', frontText: 'Capital de Canadá', backText: 'Ottawa', hint: 'No es Toronto ni Montreal', categoryTag: 'América', difficulty: 'INTERMEDIATE' },
      { slug: 'fc-cap-brasil', frontText: 'Capital de Brasil', backText: 'Brasilia', categoryTag: 'América', difficulty: 'BASIC' },
      { slug: 'fc-cap-japon', frontText: 'Capital de Japón', backText: 'Tokio', categoryTag: 'Asia', difficulty: 'BASIC' },
      { slug: 'fc-cap-turquia', frontText: 'Capital de Turquía', backText: 'Ankara', hint: 'No es Estambul', categoryTag: 'Asia/Europa', difficulty: 'INTERMEDIATE' },
      { slug: 'fc-cap-suiza', frontText: 'Ciudad federal (capital de facto) de Suiza', backText: 'Berna', categoryTag: 'Europa', difficulty: 'INTERMEDIATE' },
    ],
    questions: [
      {
        slug: 'q-cap-1',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'BASIC',
        questionMode: 'QUICK',
        prompt: '¿Cuál es la capital de Francia?',
        options: [
          { id: 'a', text: 'Lyon' },
          { id: 'b', text: 'París' },
          { id: 'c', text: 'Marsella' },
          { id: 'd', text: 'Niza' },
        ],
        correctOptionIds: ['b'],
        explanation: 'París es la capital y ciudad más poblada de Francia.',
      },
      {
        slug: 'q-cap-2',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'INTERMEDIATE',
        questionMode: 'TEST',
        prompt: '¿Cuál es la capital oficial de Australia?',
        options: [
          { id: 'a', text: 'Sídney' },
          { id: 'b', text: 'Melbourne' },
          { id: 'c', text: 'Canberra' },
          { id: 'd', text: 'Perth' },
        ],
        correctOptionIds: ['c'],
        explanation: 'Canberra fue fundada y elegida como capital de Australia en 1913.',
      },
      {
        slug: 'q-cap-3',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'INTERMEDIATE',
        questionMode: 'TEST',
        prompt: '¿Cuál es la capital de Canadá?',
        options: [
          { id: 'a', text: 'Toronto' },
          { id: 'b', text: 'Vancouver' },
          { id: 'c', text: 'Montreal' },
          { id: 'd', text: 'Ottawa' },
        ],
        correctOptionIds: ['d'],
        explanation: 'Ottawa (en la provincia de Ontario) es la capital de Canadá.',
      },
      {
        slug: 'q-cap-4',
        questionType: 'TRUE_FALSE',
        difficulty: 'BASIC',
        questionMode: 'QUICK',
        prompt: 'Ankara es la capital de Turquía, no Estambul.',
        options: [
          { id: 't', text: 'Verdadero' },
          { id: 'f', text: 'Falso' },
        ],
        correctOptionIds: ['t'],
        explanation: 'Estambul es la ciudad más poblada, pero Ankara es la capital desde 1923.',
      },
    ],
  },
  {
    slug: 'comunidades-autonomas-espana',
    subjectSlug: 'geografia',
    categorySlug: 'geografia-espana',
    moduleNumber: 202,
    title: 'Comunidades Autónomas y capitales de España',
    description: 'Repasa las 17 comunidades autónomas, sus 2 ciudades autónomas y las sedes institucionales o capitales.',
    difficulty: 'BASIC',
    estimatedMinutes: 16,
    displayOrder: 6,
    diagramType: 'geography_capitals',
    keyFacts: [
      { title: 'Organización territorial', detail: 'España se compone de 17 Comunidades Autónomas (50 provincias) y 2 Ciudades Autónomas: Ceuta y Melilla.' },
      { title: 'Capitales menos evidentes', detail: 'Extremadura → Mérida · Castilla-La Mancha → Toledo · Galicia → Santiago de Compostela · País Vasco → Vitoria-Gasteiz (sede de instituciones comunes).' },
      { title: 'Comunidades uniprovinciales', detail: 'Asturias (Oviedo), Cantabria (Santander), La Rioja (Logroño), Navarra (Pamplona), Madrid (Madrid), Región de Murcia (Murcia) e Illes Balears (Palma).' },
    ],
    solvedExamples: [],
    resources: [],
    lessons: [
      {
        slug: 'geografia-espana-ccaa-leccion',
        title: 'Comunidades Autónomas y capitales autonómicas',
        summary: 'Lista verificada de las 17 comunidades autónomas y 2 ciudades autónomas de España.',
        estimatedMinutes: 9,
        displayOrder: 1,
        contentMarkdown:
          'España cuenta con **17 comunidades autónomas** y **2 ciudades autónomas** (Ceuta y Melilla).\n\n- **Andalucía**: Sevilla | **Aragón**: Zaragoza | **Principado de Asturias**: Oviedo\n- **Illes Balears**: Palma | **Canarias**: Las Palmas de Gran Canaria y Santa Cruz de Tenerife (capitalidad compartida)\n- **Cantabria**: Santander | **Castilla-La Mancha**: Toledo | **Castilla y León**: sin capital declarada por Estatuto (sede institucional en Valladolid)\n- **Cataluña**: Barcelona | **Comunitat Valenciana**: Valencia | **Extremadura**: Mérida\n- **Galicia**: Santiago de Compostela | **Comunidad de Madrid**: Madrid | **Región de Murcia**: Murcia\n- **Comunidad Foral de Navarra**: Pamplona | **País Vasco**: Vitoria-Gasteiz (sede institucional) | **La Rioja**: Logroño',
        examples: [],
        glossary: [],
        reviewQuestions: [
          { question: '¿Cuál es la capital de Extremadura?', keyAnswer: 'Mérida (provincia de Badajoz).' },
        ],
      },
    ],
    flashcards: [
      { slug: 'fc-es-ext', frontText: 'Capital de Extremadura', backText: 'Mérida', categoryTag: 'España', difficulty: 'BASIC' },
      { slug: 'fc-es-gal', frontText: 'Capital de Galicia', backText: 'Santiago de Compostela', categoryTag: 'España', difficulty: 'BASIC' },
      { slug: 'fc-es-clm', frontText: 'Capital de Castilla-La Mancha', backText: 'Toledo', categoryTag: 'España', difficulty: 'BASIC' },
      { slug: 'fc-es-pv', frontText: 'Sede de las instituciones comunes del País Vasco', backText: 'Vitoria-Gasteiz', categoryTag: 'España', difficulty: 'INTERMEDIATE' },
      { slug: 'fc-es-rioja', frontText: 'Capital de La Rioja', backText: 'Logroño', categoryTag: 'España', difficulty: 'BASIC' },
      { slug: 'fc-es-can', frontText: 'Capitales de Canarias', backText: 'Las Palmas de Gran Canaria y Santa Cruz de Tenerife (compartida)', categoryTag: 'España', difficulty: 'INTERMEDIATE' },
    ],
    questions: [
      {
        slug: 'q-es-1',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'BASIC',
        questionMode: 'TEST',
        prompt: '¿Cuál es la capital de la Comunidad Autónoma de Extremadura?',
        options: [
          { id: 'a', text: 'Cáceres' },
          { id: 'b', text: 'Badajoz' },
          { id: 'c', text: 'Mérida' },
          { id: 'd', text: 'Plasencia' },
        ],
        correctOptionIds: ['c'],
        explanation: 'Mérida es la capital de Extremadura desde el Estatuto de Autonomía de 1983.',
      },
      {
        slug: 'q-es-2',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'BASIC',
        questionMode: 'QUICK',
        prompt: '¿Cuántas Ciudades Autónomas existen en España?',
        options: [
          { id: 'a', text: '17' },
          { id: 'b', text: '2 (Ceuta y Melilla)' },
          { id: 'c', text: '3' },
          { id: 'd', text: '50' },
        ],
        correctOptionIds: ['b'],
        explanation: 'España tiene 17 Comunidades Autónomas y 2 Ciudades Autónomas: Ceuta y Melilla.',
      },
    ],
  },

  // ==================== HISTORIA ====================
  {
    slug: 'edades-historia-universal',
    subjectSlug: 'historia',
    categorySlug: 'historia-universal',
    moduleNumber: 301,
    title: 'Las grandes edades de la Historia Universal',
    description: 'Cronología verificada desde la invención de la escritura hasta la Edad Contemporánea.',
    difficulty: 'BASIC',
    estimatedMinutes: 18,
    displayOrder: 7,
    diagramType: 'timeline',
    keyFacts: [
      { title: 'Edad Antigua (c. 3300 a. C. – 476 d. C.)', detail: 'Inicia con la invención de la escritura en Mesopotamia/Egipto y termina con la caída del Imperio romano de Occidente (476).' },
      { title: 'Edad Media (476 – 1453 / 1492)', detail: 'Feudalismo, reinos cristianos e islámicos; fin simbolizado por la caída de Constantinopla (1453) o llegada a América (1492).' },
      { title: 'Edad Moderna (1492 – 1789)', detail: 'Renacimiento, Humanismo, monarquías absolutas, Ilustración e imprenta de Gutenberg.' },
      { title: 'Edad Contemporánea (1789 – presente)', detail: 'Inicia con la Revolución Francesa (1789), seguida de la Revolución Industrial y los sistemas constitucionales.' },
    ],
    solvedExamples: [],
    resources: [],
    lessons: [
      {
        slug: 'historia-edades-leccion',
        title: 'Línea temporal de la Prehistoria a la Edad Contemporánea',
        summary: 'Hitos exactos que marcan el cambio de etapa histórica y sus características clave.',
        estimatedMinutes: 10,
        displayOrder: 1,
        contentMarkdown:
          'Para ubicarte en cualquier examen de Historia, domina los cuatro grandes cortes cronológicos:\n\n1. **Edad Antigua (≈ 3300 a. C. – 476 d. C.)**: Escritura cuneiforme, Egipto faraónico, democracia ateniense y Derecho romano.\n2. **Edad Media (476 – 1453/1492)**: Sociedad estamental feudal, desarrollo del Islam y auge posterior de las universidades y ciudades.\n3. **Edad Moderna (1492 – 1789)**: Renacimiento humanista, exploración oceánica, Revolución Científica (Copérnico, Galileo, Newton) e Ilustración.\n4. **Edad Contemporánea (1789 – actualidad)**: Declaración de los Derechos del Hombre y del Ciudadano (1789), industrialización, sufragio y derechos humanos.',
        examples: [],
        glossary: [
          { term: 'Ilustración', definition: 'Movimiento intelectual del siglo XVIII basado en la razón, la ciencia y la división de poderes.' },
        ],
        reviewQuestions: [
          { question: '¿Qué hecho de 1789 marca tradicionalmente el inicio de la Edad Contemporánea?', keyAnswer: 'La Revolución Francesa.' },
        ],
      },
    ],
    flashcards: [
      { slug: 'fc-his-1', frontText: 'Año de caída del Imperio romano de Occidente (fin Edad Antigua)', backText: '476 d. C.', categoryTag: 'Cronología', difficulty: 'BASIC' },
      { slug: 'fc-his-2', frontText: '¿Qué evento marca el inicio de la Edad Contemporánea en 1789?', backText: 'La Revolución Francesa', categoryTag: 'Cronología', difficulty: 'BASIC' },
      { slug: 'fc-his-3', frontText: 'Tres pensadores clave de la Ilustración francesa', backText: 'Montesquieu (división de poderes), Voltaire y Rousseau', categoryTag: 'Edad Moderna', difficulty: 'INTERMEDIATE' },
    ],
    questions: [
      {
        slug: 'q-his-1',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'BASIC',
        questionMode: 'TEST',
        prompt: '¿Qué acontecimiento marca el inicio de la Edad Antigua frente a la Prehistoria?',
        options: [
          { id: 'a', text: 'El descubrimiento del fuego' },
          { id: 'b', text: 'La invención de la escritura' },
          { id: 'c', text: 'La Revolución Industrial' },
          { id: 'd', text: 'La caída de Constantinopla' },
        ],
        correctOptionIds: ['b'],
        explanation: 'La aparición de los primeros registros escritos (~3300 a. C. en Sumeria) marca el paso de la Prehistoria a la Historia.',
      },
      {
        slug: 'q-his-2',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'BASIC',
        questionMode: 'QUICK',
        prompt: '¿En qué año estalló la Revolución Francesa?',
        options: [
          { id: 'a', text: '1492' },
          { id: 'b', text: '1789' },
          { id: 'c', text: '1812' },
          { id: 'd', text: '1914' },
        ],
        correctOptionIds: ['b'],
        explanation: 'La toma de la Bastilla tuvo lugar el 14 de julio de 1789.',
      },
    ],
  },
  {
    slug: 'siglos-xix-xx-hitos',
    subjectSlug: 'historia',
    categorySlug: 'historia-contemporanea',
    moduleNumber: 302,
    title: 'Revolución Industrial y siglos XIX–XX',
    description: 'Comprende las transformaciones tecnológicas, conflictos mundiales y construcción democrática europea.',
    difficulty: 'INTERMEDIATE',
    estimatedMinutes: 18,
    displayOrder: 8,
    diagramType: 'timeline',
    keyFacts: [
      { title: 'Primera Revolución Industrial', detail: 'Iniciada en Gran Bretaña (~1760–1840) con la máquina de vapor de James Watt, el carbón, el sector textil y el ferrocarril.' },
      { title: 'Constitución de Cádiz', detail: 'Promulgada el 19 de marzo de 1812 ("La Pepa"), primera constitución liberal española.' },
      { title: 'Guerras Mundiales', detail: 'Primera Guerra Mundial: 1914–1918. Segunda Guerra Mundial: 1939–1945 (creación de la ONU en 1945).' },
      { title: 'Constitución Española vigente', detail: 'Aprobada en referéndum el 6 de diciembre de 1978.' },
    ],
    solvedExamples: [],
    resources: [],
    lessons: [
      {
        slug: 'historia-xx-leccion',
        title: 'Transformación industrial y orden internacional tras 1945',
        summary: 'Diferencias entre la 1.ª y 2.ª Revolución Industrial y fechas imprescindibles del siglo XX.',
        estimatedMinutes: 10,
        displayOrder: 1,
        contentMarkdown:
          'La **Primera Revolución Industrial** (Gran Bretaña, s. XVIII) usó carbón y vapor. La **Segunda Revolución Industrial** (finales s. XIX) impulsó la electricidad, el petróleo, el acero y la producción en cadena.\n\n### Fechas clave del siglo XX\n- **1914–1918**: Primera Guerra Mundial (Tratado de Versalles en 1919).\n- **1929**: Crack bursátil de Nueva York y Gran Depresión.\n- **1939–1945**: Segunda Guerra Mundial.\n- **1945**: Fundación de la ONU · **1948**: Declaración Universal de los Derechos Humanos.\n- **1978**: Constitución Española democrática.',
        examples: [],
        glossary: [],
        reviewQuestions: [
          { question: '¿Qué fuentes de energía protagonizaron la Segunda Revolución Industrial?', keyAnswer: 'La electricidad y el petróleo.' },
        ],
      },
    ],
    flashcards: [
      { slug: 'fc-h20-1', frontText: 'Fechas de la Primera Guerra Mundial', backText: '1914 – 1918', categoryTag: 'Siglo XX', difficulty: 'BASIC' },
      { slug: 'fc-h20-2', frontText: 'Fechas de la Segunda Guerra Mundial', backText: '1939 – 1945', categoryTag: 'Siglo XX', difficulty: 'BASIC' },
      { slug: 'fc-h20-3', frontText: 'Fecha de aprobación en referéndum de la Constitución Española actual', backText: '6 de diciembre de 1978', categoryTag: 'España', difficulty: 'BASIC' },
    ],
    questions: [
      {
        slug: 'q-h20-1',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'BASIC',
        questionMode: 'TEST',
        prompt: '¿Qué fuente de energía y máquina impulsaron principalmente la Primera Revolución Industrial?',
        options: [
          { id: 'a', text: 'Energía solar y microprocesadores' },
          { id: 'b', text: 'Carbón y máquina de vapor' },
          { id: 'c', text: 'Energía nuclear y turbinas' },
          { id: 'd', text: 'Petróleo y motor eléctrico' },
        ],
        correctOptionIds: ['b'],
        explanation: 'El carbón mineral y la máquina de vapor perfeccionada por James Watt transformaron fábricas y transportes.',
      },
    ],
  },

  // ==================== CIENCIAS ====================
  {
    slug: 'tabla-periodica-elementos',
    subjectSlug: 'ciencias',
    categorySlug: 'quimica',
    moduleNumber: 401,
    title: 'Tabla Periódica y elementos químicos',
    description: 'Explora grupos, periodos, símbolos químicos reales, número atómico y propiedades de metales, no metales y gases nobles.',
    difficulty: 'INTERMEDIATE',
    estimatedMinutes: 22,
    displayOrder: 9,
    diagramType: 'periodic_table',
    keyFacts: [
      { title: 'Número atómico (Z)', detail: 'Indica el número de protones en el núcleo del átomo y determina de qué elemento se trata.' },
      { title: 'Ordenación moderna', detail: 'La tabla periódica actual ordena los 118 elementos por número atómico creciente en 18 grupos (columnas) y 7 periodos (filas).' },
      { title: 'Símbolos con raíz latina', detail: 'Na = Sodio (Natrium), K = Potasio (Kalium), Fe = Hierro (Ferrum), Au = Oro (Aurum), Ag = Plata (Argentum), Cu = Cobre (Cuprum).' },
    ],
    solvedExamples: [
      {
        title: 'Interpretar el Carbono (C, Z = 6)',
        problem: 'Un átomo neutro de carbono tiene Z = 6 y número másico A = 12.',
        steps: [
          'Z = 6 significa que tiene 6 protones.',
          'Al ser neutro, tiene también 6 electrones.',
          'Neutrones = A - Z = 12 - 6 = 6 neutrones.',
        ],
        answer: '6 protones, 6 electrones y 6 neutrones',
      },
    ],
    resources: [],
    lessons: [
      {
        slug: 'quimica-tabla-periodica-leccion',
        title: 'Estructura de la Tabla Periódica y símbolos esenciales',
        summary: 'Aprende a leer grupos, periodos, familias químicas y los símbolos que más caen en exámenes.',
        estimatedMinutes: 12,
        displayOrder: 1,
        contentMarkdown:
          'Cada casilla de la Tabla Periódica muestra el **símbolo químico** (primera letra mayúscula, segunda si existe siempre minúscula), el **número atómico (Z)** y la **masa atómica**.\n\n### Familias principales\n- **Grupo 1 (Alcalinos)**: Li, Na, K (muy reactivos; no incluye el H como metal).\n- **Grupo 17 (Halógenos)**: F, Cl, Br, I.\n- **Grupo 18 (Gases nobles)**: He, Ne, Ar, Kr, Xe, Rn (capa de valencia completa, muy estables).',
        examples: [],
        glossary: [
          { term: 'Enlace covalente', definition: 'Unión entre átomos no metálicos que comparten pares de electrones (ej. H₂O, CO₂).' },
          { term: 'Enlace iónico', definition: 'Atracción electrostática entre un catión metálico y un anión no metálico (ej. NaCl).' },
        ],
        reviewQuestions: [
          { question: '¿Cuál es el símbolo químico del Potasio y por qué no empieza por P?', keyAnswer: 'K (del latín medieval Kalium); P corresponde al Fósforo (Phosphorus).' },
        ],
      },
    ],
    flashcards: [
      { slug: 'fc-qui-1', frontText: 'Símbolo químico del Sodio', backText: 'Na (Z = 11, del latín Natrium)', categoryTag: 'Símbolos', difficulty: 'BASIC' },
      { slug: 'fc-qui-2', frontText: 'Símbolo químico del Potasio', backText: 'K (Z = 19, del latín Kalium)', categoryTag: 'Símbolos', difficulty: 'BASIC' },
      { slug: 'fc-qui-3', frontText: 'Símbolo químico del Hierro', backText: 'Fe (Z = 26, del latín Ferrum)', categoryTag: 'Símbolos', difficulty: 'BASIC' },
      { slug: 'fc-qui-4', frontText: 'Símbolo químico del Oro', backText: 'Au (Z = 79, del latín Aurum)', categoryTag: 'Símbolos', difficulty: 'BASIC' },
      { slug: 'fc-qui-5', frontText: 'Elemento con Z = 1', backText: 'Hidrógeno (H)', categoryTag: 'Números atómicos', difficulty: 'BASIC' },
      { slug: 'fc-qui-6', frontText: 'Elemento con Z = 8', backText: 'Oxígeno (O)', categoryTag: 'Números atómicos', difficulty: 'BASIC' },
    ],
    questions: [
      {
        slug: 'q-qui-1',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'BASIC',
        questionMode: 'QUICK',
        prompt: '¿Qué indica exactamente el número atómico (Z) de un elemento?',
        options: [
          { id: 'a', text: 'El número de neutrones' },
          { id: 'b', text: 'El número de protones en su núcleo' },
          { id: 'c', text: 'Su masa molecular en gramos' },
          { id: 'd', text: 'El número de enlaces posibles' },
        ],
        correctOptionIds: ['b'],
        explanation: 'El número atómico Z es igual al número de protones del núcleo y define al elemento.',
      },
      {
        slug: 'q-qui-2',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'BASIC',
        questionMode: 'TEST',
        prompt: '¿Cuál es el símbolo químico correcto del Potasio?',
        options: [
          { id: 'a', text: 'P' },
          { id: 'b', text: 'Po' },
          { id: 'c', text: 'Pt' },
          { id: 'd', text: 'K' },
        ],
        correctOptionIds: ['d'],
        explanation: 'K procede de Kalium. P es fósforo, Po es polonio y Pt es platino.',
      },
    ],
  },
  {
    slug: 'celula-y-fotosintesis',
    subjectSlug: 'ciencias',
    categorySlug: 'biologia',
    moduleNumber: 402,
    title: 'La célula y la fotosíntesis',
    description: 'Distingue células procariotas y eucariotas, orgánulos principales y la ecuación de la fotosíntesis.',
    difficulty: 'BASIC',
    estimatedMinutes: 18,
    displayOrder: 10,
    diagramType: 'none',
    keyFacts: [
      { title: 'Procariota vs Eucariota', detail: 'La procariota (bacterias) carece de núcleo rodeado de membrana; la eucariota (animales, plantas, hongos) sí tiene núcleo verdadero.' },
      { title: 'Mitocondrias', detail: 'Realizan la respiración celular para obtener energía en forma de ATP.' },
      { title: 'Cloroplastos (célula vegetal)', detail: 'Contienen clorofila y llevan a cabo la fotosíntesis: 6 CO₂ + 6 H₂O + luz → C₆H₁₂O₆ + 6 O₂.' },
    ],
    solvedExamples: [],
    resources: [],
    lessons: [
      {
        slug: 'biologia-celula-leccion',
        title: 'Tipos celulares, orgánulos y metabolismo energético',
        summary: 'Diferencias entre célula animal y vegetal y papel de mitocondrias y cloroplastos.',
        estimatedMinutes: 10,
        displayOrder: 1,
        contentMarkdown:
          'Toda célula viva comparte tres componentes básicos: **membrana plasmática**, **citoplasma** y **material genético (ADN)**.\n\n### Exclusivo de la célula vegetal frente a la animal\n- **Pared celular** rígida de celulosa.\n- **Cloroplastos** para realizar la fotosíntesis.\n- **Gran vacuola central** para almacenar agua y turgencia.',
        examples: [],
        glossary: [
          { term: 'Ribosomas', definition: 'Estructuras presentes en procariotas y eucariotas encargadas de sintetizar proteínas.' },
        ],
        reviewQuestions: [
          { question: '¿Qué gas liberan las plantas como producto de la fotosíntesis?', keyAnswer: 'Oxígeno (O₂).' },
        ],
      },
    ],
    flashcards: [
      { slug: 'fc-bio-1', frontText: 'Orgánulo encargado de la respiración celular y producción de ATP', backText: 'Mitocondria', categoryTag: 'Orgánulos', difficulty: 'BASIC' },
      { slug: 'fc-bio-2', frontText: 'Diferencia clave entre célula procariota y eucariota', backText: 'La eucariota tiene el ADN encerrado en un núcleo con membrana nuclear; la procariota no.', categoryTag: 'Tipos celulares', difficulty: 'BASIC' },
      { slug: 'fc-bio-3', frontText: 'Orgánulo vegetal donde ocurre la fotosíntesis', backText: 'Cloroplasto', categoryTag: 'Célula vegetal', difficulty: 'BASIC' },
    ],
    questions: [
      {
        slug: 'q-bio-1',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'BASIC',
        questionMode: 'TEST',
        prompt: '¿Qué orgánulo es exclusivo de las células vegetales y algas fotosintéticas?',
        options: [
          { id: 'a', text: 'Mitocondria' },
          { id: 'b', text: 'Ribosoma' },
          { id: 'c', text: 'Cloroplasto' },
          { id: 'd', text: 'Membrana plasmática' },
        ],
        correctOptionIds: ['c'],
        explanation: 'Las células animales poseen mitocondrias y ribosomas, pero carecen de cloroplastos y pared de celulosa.',
      },
    ],
  },
  {
    slug: 'leyes-newton-cinematica',
    subjectSlug: 'ciencias',
    categorySlug: 'fisica',
    moduleNumber: 403,
    title: 'Leyes de Newton, velocidad y energía',
    description: 'Comprende el movimiento rectilíneo uniforme, la fuerza neta (F = m·a) y la conservación de la energía.',
    difficulty: 'INTERMEDIATE',
    estimatedMinutes: 19,
    displayOrder: 11,
    diagramType: 'equation_steps',
    keyFacts: [
      { title: '1.ª Ley (Inercia)', detail: 'Un cuerpo permanece en reposo o en MRU salvo que actúe una fuerza neta distinta de cero.' },
      { title: '2.ª Ley (Dinámica)', detail: 'F = m · a (Newtons = kg × m/s²).' },
      { title: '3.ª Ley (Acción y Reacción)', detail: 'Si A ejerce una fuerza sobre B, B ejerce sobre A una fuerza de igual módulo y dirección, pero sentido opuesto.' },
      { title: 'Energía cinética', detail: 'Ec = ½ · m · v² (en Julios, J).' },
    ],
    solvedExamples: [
      {
        title: 'Calcular la fuerza neta',
        problem: '¿Qué fuerza neta acelera un carrito de 15 kg a 2 m/s²?',
        steps: ['Identifica datos en SI: m = 15 kg, a = 2 m/s²', 'Aplica 2.ª Ley: F = 15 × 2 = 30 N'],
        answer: '30 N (Newtons)',
      },
    ],
    resources: [],
    lessons: [
      {
        slug: 'fisica-newton-leccion',
        title: 'Las tres leyes de Newton y magnitudes del movimiento',
        summary: 'Unidades del Sistema Internacional y resolución de problemas básicos de fuerza y MRU.',
        estimatedMinutes: 10,
        displayOrder: 1,
        contentMarkdown:
          'En el **Sistema Internacional (SI)**:\n- Distancia: metro (`m`) | Tiempo: segundo (`s`) | Velocidad: `m/s` (para pasar de `km/h` a `m/s`, divide entre `3,6`).\n- Masa: kilogramo (`kg`) | Fuerza: Newton (`N`).\n- Energía y Trabajo: Julio (`J`).',
        examples: [],
        glossary: [],
        reviewQuestions: [
          { question: '¿Cuántos m/s son 72 km/h?', keyAnswer: '72 / 3,6 = 20 m/s.' },
        ],
      },
    ],
    flashcards: [
      { slug: 'fc-fis-1', frontText: 'Fórmula de la 2.ª Ley de Newton', backText: 'F = m · a (Fuerza = masa × aceleración)', categoryTag: 'Dinámica', difficulty: 'BASIC' },
      { slug: 'fc-fis-2', frontText: 'Conversión rápida de km/h a m/s', backText: 'Dividir entre 3,6 (ej. 36 km/h = 10 m/s)', categoryTag: 'Cinemática', difficulty: 'INTERMEDIATE' },
    ],
    questions: [
      {
        slug: 'q-fis-1',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'BASIC',
        questionMode: 'TEST',
        prompt: 'Si aplicamos una fuerza neta de 24 N a un objeto de 4 kg, ¿qué aceleración adquiere?',
        options: [
          { id: 'a', text: '96 m/s²' },
          { id: 'b', text: '6 m/s²' },
          { id: 'c', text: '20 m/s²' },
          { id: 'd', text: '0,16 m/s²' },
        ],
        correctOptionIds: ['b'],
        explanation: 'a = F / m = 24 N / 4 kg = 6 m/s².',
      },
    ],
  },

  // ==================== IDIOMAS ====================
  {
    slug: 'verbos-irregulares-ingles',
    subjectSlug: 'idiomas',
    categorySlug: 'ingles-verbos',
    moduleNumber: 501,
    title: 'Verbos irregulares esenciales en inglés',
    description: 'Domina las tres formas (Base · Past Simple · Past Participle) de los verbos irregulares más frecuentes.',
    difficulty: 'BASIC',
    estimatedMinutes: 20,
    displayOrder: 12,
    diagramType: 'grammar_table',
    keyFacts: [
      { title: 'Tres columnas esenciales', detail: 'Base Form (infinitivo) → Past Simple (pasado acabado) → Past Participle (tiempos perfectos y pasiva).' },
      { title: 'Patrón A-B-C', detail: 'Tres formas distintas: go · went · gone | write · wrote · written | speak · spoke · spoken | see · saw · seen.' },
      { title: 'Patrón A-B-B', detail: 'Pasado y participio iguales: buy · bought · bought | teach · taught · taught | make · made · made | find · found · found.' },
      { title: 'Patrón A-A-A', detail: 'Invariables: cut · cut · cut | put · put · put | read · read · read (cambia pronunciación a /red/).' },
    ],
    solvedExamples: [],
    resources: [],
    lessons: [
      {
        slug: 'ingles-irregulares-leccion',
        title: 'Cómo memorizar verbos irregulares por patrones de sonido',
        summary: 'Agrupación inteligente para recordar 30+ verbos irregulares sin estudiar a ciegas.',
        estimatedMinutes: 10,
        displayOrder: 1,
        contentMarkdown:
          'Agrupar los verbos irregulares por patrón fonético reduce el esfuerzo a la mitad:\n\n- **i → a → u**: `begin / began / begun` · `drink / drank / drunk` · `sing / sang / sung` · `swim / swam / swum`\n- **-ought / -aught**: `buy / bought / bought` · `think / thought / thought` · `teach / taught / taught` · `catch / caught / caught`\n- **-ew / -own**: `know / knew / known` · `grow / grew / grown` · `fly / flew / flown`',
        examples: [],
        glossary: [
          { term: 'Past Participle', definition: 'Tercera columna verbal; se usa con have/has (Present Perfect) y con be (voz pasiva).' },
        ],
        reviewQuestions: [
          { question: '¿Cuál es el Past Simple y Past Participle de "write"?', keyAnswer: 'wrote / written.' },
        ],
      },
    ],
    flashcards: [
      { slug: 'fc-eng-be', frontText: 'be (ser / estar)', backText: 'was / were · been', categoryTag: 'Esenciales', difficulty: 'BASIC' },
      { slug: 'fc-eng-go', frontText: 'go (ir)', backText: 'went · gone', categoryTag: 'Patrón A-B-C', difficulty: 'BASIC' },
      { slug: 'fc-eng-write', frontText: 'write (escribir)', backText: 'wrote · written', categoryTag: 'Patrón A-B-C', difficulty: 'BASIC' },
      { slug: 'fc-eng-take', frontText: 'take (tomar / llevar)', backText: 'took · taken', categoryTag: 'Patrón A-B-C', difficulty: 'BASIC' },
      { slug: 'fc-eng-see', frontText: 'see (ver)', backText: 'saw · seen', categoryTag: 'Patrón A-B-C', difficulty: 'BASIC' },
      { slug: 'fc-eng-buy', frontText: 'buy (comprar)', backText: 'bought · bought', categoryTag: '-ought', difficulty: 'BASIC' },
      { slug: 'fc-eng-think', frontText: 'think (pensar)', backText: 'thought · thought', categoryTag: '-ought', difficulty: 'INTERMEDIATE' },
      { slug: 'fc-eng-teach', frontText: 'teach (enseñar)', backText: 'taught · taught', categoryTag: '-aught', difficulty: 'INTERMEDIATE' },
      { slug: 'fc-eng-begin', frontText: 'begin (empezar)', backText: 'began · begun', categoryTag: 'i-a-u', difficulty: 'INTERMEDIATE' },
      { slug: 'fc-eng-know', frontText: 'know (saber / conocer)', backText: 'knew · known', categoryTag: '-ew / -own', difficulty: 'BASIC' },
    ],
    questions: [
      {
        slug: 'q-eng-1',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'BASIC',
        questionMode: 'TEST',
        prompt: 'Completa la frase en Past Simple: "Yesterday she ____ an email to her teacher." (write)',
        options: [
          { id: 'a', text: 'writed' },
          { id: 'b', text: 'wrote' },
          { id: 'c', text: 'written' },
          { id: 'd', text: 'writes' },
        ],
        correctOptionIds: ['b'],
        explanation: 'Para acciones acabadas en el pasado ("Yesterday") se usa la 2.ª columna: wrote.',
      },
      {
        slug: 'q-eng-2',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'INTERMEDIATE',
        questionMode: 'QUICK',
        prompt: '¿Cuál es el Past Participle de "go"? ("They have ____ to the library.")',
        options: [
          { id: 'a', text: 'went' },
          { id: 'b', text: 'goed' },
          { id: 'c', text: 'gone' },
          { id: 'd', text: 'going' },
        ],
        correctOptionIds: ['c'],
        explanation: 'Tras have/has en Present Perfect se emplea la 3.ª columna: gone.',
      },
    ],
  },
  {
    slug: 'tiempos-verbales-ingles',
    subjectSlug: 'idiomas',
    categorySlug: 'ingles-gramatica',
    moduleNumber: 502,
    title: 'Present Simple, Past Simple y Present Perfect',
    description: 'Cuándo elegir cada tiempo verbal en inglés según marcadores temporales y contexto real.',
    difficulty: 'INTERMEDIATE',
    estimatedMinutes: 16,
    displayOrder: 13,
    diagramType: 'grammar_table',
    keyFacts: [
      { title: 'Present Simple', detail: 'Hábitos, rutinas y verdades generales (always, usually, every day). Recuerda -s/-es en he/she/it.' },
      { title: 'Past Simple', detail: 'Acciones completadas en un momento pasado específico (yesterday, last week, in 2020).' },
      { title: 'Present Perfect', detail: 'have/has + Past Participle: experiencias de vida o acciones pasadas con efecto en el presente (already, yet, ever, since, for).' },
    ],
    solvedExamples: [],
    resources: [],
    lessons: [
      {
        slug: 'ingles-tiempos-leccion',
        title: 'Past Simple vs Present Perfect sin confusiones',
        summary: 'Diferencia clave entre tiempo cerrado (ago, yesterday) y periodo abierto (for, since, yet).',
        estimatedMinutes: 9,
        displayOrder: 1,
        contentMarkdown:
          'Si mencionas **cuándo** ocurrió exactamente en el pasado (`last night`, `two days ago`, `in 2019`), usa **Past Simple**.\n\nSi el periodo sigue abierto hasta hoy (`this week`, `since Monday`, `for 3 years`) o preguntas por experiencia (`Have you ever...?`), usa **Present Perfect** (`have/has + V3`).',
        examples: [],
        glossary: [],
        reviewQuestions: [
          { question: '¿Cuál es correcta: "I have seen him yesterday" o "I saw him yesterday"?', keyAnswer: '"I saw him yesterday", porque "yesterday" indica tiempo acabado.' },
        ],
      },
    ],
    flashcards: [
      { slug: 'fc-tense-1', frontText: 'Marcadores típicos de Past Simple', backText: 'yesterday, last week/year, ... ago, in 2021', categoryTag: 'Past Simple', difficulty: 'BASIC' },
      { slug: 'fc-tense-2', frontText: 'Marcadores típicos de Present Perfect', backText: 'already, yet, just, ever, never, since, for', categoryTag: 'Present Perfect', difficulty: 'BASIC' },
    ],
    questions: [
      {
        slug: 'q-tense-1',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'INTERMEDIATE',
        questionMode: 'TEST',
        prompt: 'Elige la opción gramaticalmente correcta:',
        options: [
          { id: 'a', text: 'I have lived in Madrid since 2022.' },
          { id: 'b', text: 'I lived in Madrid since 2022.' },
          { id: 'c', text: 'I am live in Madrid since 2022.' },
          { id: 'd', text: 'I have live in Madrid since 2022.' },
        ],
        correctOptionIds: ['a'],
        explanation: 'Con "since + punto de inicio" hasta el presente se utiliza Present Perfect: have lived.',
      },
    ],
  },

  // ==================== TECNOLOGÍA E INFORMÁTICA ====================
  {
    slug: 'html-semantico-css-moderno',
    subjectSlug: 'tecnologia',
    categorySlug: 'desarrollo-web',
    moduleNumber: 601,
    title: 'HTML semántico y CSS moderno',
    description: 'Estructura páginas web accesibles con etiquetas semánticas, modelo de caja, Flexbox y CSS Grid.',
    difficulty: 'BASIC',
    estimatedMinutes: 20,
    displayOrder: 14,
    diagramType: 'web_code',
    keyFacts: [
      { title: 'HTML Semántico', detail: 'Usa <header>, <nav>, <main>, <article>, <section> y <footer> en lugar de abusar de <div>.' },
      { title: 'Box Model', detail: 'Todo elemento tiene: content → padding → border → margin. Con box-sizing: border-box el ancho incluye padding y borde.' },
      { title: 'Flexbox vs Grid', detail: 'Flexbox organiza elementos en 1 dimensión (fila o columna); CSS Grid crea rejillas en 2 dimensiones (filas y columnas).' },
    ],
    solvedExamples: [
      {
        title: 'Centrar contenido con Flexbox',
        problem: 'Necesitas centrar vertical y horizontalmente una tarjeta dentro de un contenedor.',
        steps: [
          'Aplica display: flex al contenedor padre.',
          'Añade justify-content: center (eje principal) y align-items: center (eje secundario).',
        ],
        answer: 'display: flex; justify-content: center; align-items: center;',
      },
    ],
    resources: [],
    lessons: [
      {
        slug: 'web-html-css-leccion',
        title: 'Arquitectura semántica, Box Model y diseño adaptable',
        summary: 'Buenas prácticas de HTML5 y CSS3 para interfaces limpias y accesibles.',
        estimatedMinutes: 10,
        displayOrder: 1,
        contentMarkdown:
          'El **HTML semántico** mejora tanto la accesibilidad para lectores de pantalla como el SEO.\n\n### Propiedades CSS imprescindibles\n- `box-sizing: border-box;` evita que el padding desborde el ancho declarado.\n- `display: flex; gap: 1rem;` alinea controles en barra o filas.\n- `display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));` genera cuadrículas responsivas sin media queries complejas.',
        examples: [],
        glossary: [
          { term: 'Atributo alt', definition: 'Texto alternativo obligatorio en <img> que describe la imagen si no carga o para lectores de pantalla.' },
        ],
        reviewQuestions: [
          { question: '¿Qué diferencia hay entre padding y margin en CSS?', keyAnswer: 'Padding es el espacio interior entre contenido y borde; margin es el espacio exterior entre el borde y otros elementos.' },
        ],
      },
    ],
    flashcards: [
      { slug: 'fc-web-1', frontText: '¿Para qué sirve box-sizing: border-box?', backText: 'Hace que width y height incluyan contenido, padding y border sin sumar tamaño extra.', categoryTag: 'CSS', difficulty: 'INTERMEDIATE' },
      { slug: 'fc-web-2', frontText: '¿Cuándo usar Flexbox frente a CSS Grid?', backText: 'Flexbox para layouts en 1 dimensión (fila o columna); Grid para estructuras en 2 dimensiones (filas + columnas).', categoryTag: 'Layout', difficulty: 'BASIC' },
    ],
    questions: [
      {
        slug: 'q-web-1',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'BASIC',
        questionMode: 'TEST',
        prompt: '¿Qué etiqueta HTML5 identifica el contenido principal único de una página?',
        options: [
          { id: 'a', text: '<div id="top">' },
          { id: 'b', text: '<main>' },
          { id: 'c', text: '<span>' },
          { id: 'd', text: '<section>' },
        ],
        correctOptionIds: ['b'],
        explanation: 'La etiqueta <main> representa el contenido dominante y único del <body>.',
      },
    ],
  },
  {
    slug: 'logica-programacion-javascript',
    subjectSlug: 'tecnologia',
    categorySlug: 'programacion-logica',
    moduleNumber: 602,
    title: 'Fundamentos de programación y JavaScript',
    description: 'Variables (const/let), tipos de datos, condicionales, bucles, funciones y arrays paso a paso.',
    difficulty: 'BASIC',
    estimatedMinutes: 20,
    displayOrder: 15,
    diagramType: 'web_code',
    keyFacts: [
      { title: 'const vs let', detail: 'Usa const por defecto para referencias que no se reasignan y let solo cuando la variable cambie de valor. Evita var.' },
      { title: 'Igualdad estricta (===)', detail: 'Compara valor y tipo sin conversiones implícitas (5 === "5" es false).' },
      { title: 'Métodos clave de Arrays', detail: 'map() transforma cada elemento, filter() selecciona los que cumplen una condición y reduce() acumula un resultado.' },
    ],
    solvedExamples: [
      {
        title: 'Filtrar notas aprobadas con filter()',
        problem: 'Dado const notas = [4, 7, 9, 3, 6], obtén solo las ≥ 5.',
        steps: ['Aplica notas.filter((n) => n >= 5)', 'Evalúa cada elemento devolviendo un nuevo array'],
        answer: '[7, 9, 6]',
      },
    ],
    resources: [],
    lessons: [
      {
        slug: 'js-fundamentos-leccion',
        title: 'Variables, control de flujo y funciones puras',
        summary: 'Cómo razonar algoritmos básicos y evitar errores comunes de tipos en JavaScript.',
        estimatedMinutes: 10,
        displayOrder: 1,
        contentMarkdown:
          'Todo programa se apoya en tres pilares de flujo: **secuencia**, **selección** (`if / else`) e **iteración** (`for`, `while`, `for...of`).\n\n### Buenas prácticas iniciales\n1. Declara con `const` por defecto.\n2. Usa `===` en lugar de `==`.\n3. Divide problemas grandes en funciones pequeñas con parámetros claros y `return` explícito.',
        examples: [],
        glossary: [
          { term: 'Función pura', definition: 'Función que ante las mismas entradas siempre devuelve el mismo resultado y no altera estado externo.' },
        ],
        reviewQuestions: [
          { question: '¿Qué devuelve [1, 2, 3].map(x => x * 2)?', keyAnswer: '[2, 4, 6].' },
        ],
      },
    ],
    flashcards: [
      { slug: 'fc-js-1', frontText: 'Diferencia entre == y === en JavaScript', backText: '=== compara valor y tipo sin coerción; == convierte tipos antes de comparar.', categoryTag: 'Operadores', difficulty: 'BASIC' },
      { slug: 'fc-js-2', frontText: '¿Qué devuelve Array.prototype.filter()?', backText: 'Un nuevo array con los elementos que devuelven true en la función predicado.', categoryTag: 'Arrays', difficulty: 'BASIC' },
    ],
    questions: [
      {
        slug: 'q-js-1',
        questionType: 'SINGLE_CHOICE',
        difficulty: 'BASIC',
        questionMode: 'TEST',
        prompt: '¿Qué valor devuelve la expresión: [2, 5, 8, 3].filter(n => n > 4)?',
        options: [
          { id: 'a', text: '[2, 3]' },
          { id: 'b', text: '[5, 8]' },
          { id: 'c', text: 'true' },
          { id: 'd', text: '13' },
        ],
        correctOptionIds: ['b'],
        explanation: 'filter() conserva los elementos que cumplen la condición n > 4: 5 y 8.',
      },
    ],
  },
];

let schema0015Cache: { checkedAt: number; applied: boolean } | null = null;
let studentSeedEnsured = false;

export function invalidateSchema0015Cache() {
  schema0015Cache = null;
  studentSeedEnsured = false;
}

export async function isMigration0015Applied(): Promise<boolean> {
  const now = Date.now();
  if (schema0015Cache && now - schema0015Cache.checkedAt < 15_000) {
    return schema0015Cache.applied;
  }
  try {
    const pool = getPgPool();
    const res = await pool.query<{
      subj: string | null;
      flash: string | null;
      train: string | null;
      has_col: boolean;
    }>(`
      SELECT
        to_regclass('public.academy_subjects')::text AS subj,
        to_regclass('public.academy_flashcards')::text AS flash,
        to_regclass('public.recruitment_training_modules')::text AS train,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'academy_modules'
            AND column_name = 'subject_id'
        ) AS has_col
    `);
    const row = res.rows[0];
    const applied = Boolean(row?.subj && row?.flash && row?.train && row?.has_col);
    schema0015Cache = { checkedAt: now, applied };
    return applied;
  } catch {
    schema0015Cache = { checkedAt: now, applied: false };
    return false;
  }
}

export async function ensureStudentAcademySeed(): Promise<boolean> {
  const ready = await isMigration0015Applied();
  if (!ready) return false;
  if (studentSeedEnsured) return true;

  try {
    const subjectIdBySlug = new Map<string, string>();
    const categoryIdBySlug = new Map<string, string>();

    for (const s of STUDENT_SUBJECTS_SEED) {
      await db
        .insert(academySubjects)
        .values({
          slug: s.slug,
          title: s.title,
          description: s.description,
          iconName: s.iconName,
          accentColor: s.accentColor,
          displayOrder: s.displayOrder,
          isPublished: true,
          isArchived: false,
        })
        .onConflictDoNothing({ target: academySubjects.slug });

      const [subRow] = await db
        .select()
        .from(academySubjects)
        .where(eq(academySubjects.slug, s.slug))
        .limit(1);
      if (!subRow) continue;
      subjectIdBySlug.set(s.slug, subRow.id);

      for (const c of s.categories) {
        await db
          .insert(academyCategories)
          .values({
            subjectId: subRow.id,
            slug: c.slug,
            title: c.title,
            description: c.description,
            displayOrder: c.displayOrder,
            isPublished: true,
          })
          .onConflictDoNothing({ target: academyCategories.slug });

        const [catRow] = await db
          .select()
          .from(academyCategories)
          .where(eq(academyCategories.slug, c.slug))
          .limit(1);
        if (catRow) categoryIdBySlug.set(c.slug, catRow.id);
      }
    }

    for (const t of STUDENT_TOPICS_SEED) {
      const subjectId = subjectIdBySlug.get(t.subjectSlug) || null;
      const categoryId = categoryIdBySlug.get(t.categorySlug) || null;

      await db
        .insert(academyModules)
        .values({
          slug: t.slug,
          moduleNumber: t.moduleNumber,
          title: t.title,
          description: t.description,
          category: t.categorySlug.toUpperCase(),
          targetAudience: 'ALL',
          subjectId,
          categoryId,
          audienceScope: 'STUDENT',
          difficulty: t.difficulty,
          diagramType: t.diagramType,
          keyFacts: t.keyFacts,
          solvedExamples: t.solvedExamples,
          resources: t.resources,
          estimatedMinutes: t.estimatedMinutes,
          isPublished: true,
          isArchived: false,
          displayOrder: t.displayOrder,
          syncStatus: 'UP_TO_DATE',
        })
        .onConflictDoNothing({ target: academyModules.slug });

      const [modRow] = await db
        .select()
        .from(academyModules)
        .where(eq(academyModules.slug, t.slug))
        .limit(1);
      if (!modRow) continue;

      for (const l of t.lessons) {
        await db
          .insert(academyLessons)
          .values({
            moduleId: modRow.id,
            slug: l.slug,
            title: l.title,
            summary: l.summary,
            contentMarkdown: l.contentMarkdown,
            examples: l.examples,
            diagramSpec: { title: t.title, kind: 'flow', nodes: [] },
            glossary: l.glossary,
            reviewQuestions: l.reviewQuestions,
            estimatedMinutes: l.estimatedMinutes,
            displayOrder: l.displayOrder,
            isPublished: true,
            versionNumber: 1,
          })
          .onConflictDoNothing({ target: academyLessons.slug });
      }

      for (let i = 0; i < t.flashcards.length; i++) {
        const fc = t.flashcards[i];
        await db
          .insert(academyFlashcards)
          .values({
            moduleId: modRow.id,
            slug: fc.slug,
            frontText: fc.frontText,
            backText: fc.backText,
            hint: fc.hint || '',
            categoryTag: fc.categoryTag,
            difficulty: fc.difficulty,
            displayOrder: i + 1,
            isPublished: true,
          })
          .onConflictDoNothing({ target: academyFlashcards.slug });
      }

      for (let i = 0; i < t.questions.length; i++) {
        const q = t.questions[i];
        await db
          .insert(academyPracticeQuestions)
          .values({
            slug: q.slug,
            moduleId: modRow.id,
            questionType: q.questionType,
            difficulty: q.difficulty,
            questionMode: q.questionMode,
            prompt: q.prompt,
            scenarioContext: q.scenarioContext || '',
            options: q.options,
            correctOptionIds: q.correctOptionIds,
            explanation: q.explanation,
            stepByStepSolution: q.stepByStepSolution || '',
            displayOrder: i + 1,
            isActive: true,
          })
          .onConflictDoNothing({ target: academyPracticeQuestions.slug });
      }
    }

    // Ensure existing legacy staff modules stay explicitly marked STAFF_LEGACY
    await db.execute(sql`
      UPDATE public.academy_modules
      SET audience_scope = 'STAFF_LEGACY'
      WHERE slug LIKE 'mod-%' AND audience_scope <> 'STAFF_LEGACY'
    `);

    studentSeedEnsured = true;
    return true;
  } catch (err) {
    console.error('Error seeding student academy catalog:', err);
    return false;
  }
}
