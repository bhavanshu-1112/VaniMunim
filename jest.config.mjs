const sharedTransform = {
  '^.+\\.tsx?$': [
    'ts-jest',
    {
      useESM: true,
      isolatedModules: true,
      tsconfig: {
        target: 'ES2022',
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        strict: true,
        noUncheckedIndexedAccess: true,
        esModuleInterop: true,
        skipLibCheck: true,
      },
    },
  ],
};

const sharedModuleNameMapper = {
  '^(\\.{1,2}/.*)\\.js$': '$1',
  '^@vanimunim/shared$': '<rootDir>/packages/shared/src/index.ts',
};

const config = {
  projects: [
    {
      displayName: 'unit',
      testEnvironment: 'node',
      extensionsToTreatAsEsm: ['.ts', '.tsx'],
      transform: sharedTransform,
      moduleNameMapper: sharedModuleNameMapper,
      testMatch: [
        '<rootDir>/packages/*/src/**/*.unit.test.ts',
        '<rootDir>/apps/server/src/**/*.unit.test.ts',
        '<rootDir>/apps/web/src/**/*.unit.test.ts',
      ],
    },
    {
      displayName: 'integration',
      testEnvironment: 'node',
      extensionsToTreatAsEsm: ['.ts'],
      transform: sharedTransform,
      moduleNameMapper: sharedModuleNameMapper,
      testMatch: ['<rootDir>/apps/server/src/**/*.int.test.ts'],
    },
    {
      displayName: 'security',
      testEnvironment: 'node',
      extensionsToTreatAsEsm: ['.ts'],
      transform: sharedTransform,
      moduleNameMapper: sharedModuleNameMapper,
      testMatch: ['<rootDir>/apps/server/src/**/*.security.test.ts'],
    },
  ],
  collectCoverageFrom: [
    'packages/shared/src/**/*.ts',
    'apps/server/src/**/*.ts',
    '!**/*.test.ts',
    '!**/dist/**',
  ],
};

export default config;
