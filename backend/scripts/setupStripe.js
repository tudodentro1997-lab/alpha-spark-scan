import Stripe from 'stripe';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const stripeKey = process.env.STRIPE_SECRET_KEY;
if (!stripeKey) {
  console.error("ERRO: STRIPE_SECRET_KEY não encontrada no .env!");
  console.log("Por favor, crie sua conta no Stripe, pegue a chave secreta de teste e coloque no .env");
  process.exit(1);
}

const stripe = new Stripe(stripeKey);

const PRODUCTS = [
  // PLUS
  {
    name: 'Plano PLUS (Mensal)',
    description: 'Acesso às análises fundamentadas e notícias - Mensal.',
    price: 4990, // R$ 49,90
    interval: 'month',
    metadata: { plan_type: 'plus' }
  },
  {
    name: 'Plano PLUS (Trimestral)',
    description: 'Acesso às análises fundamentadas e notícias - Cobrado a cada 3 meses.',
    price: 11970, // R$ 119,70 (R$ 39,90/mês)
    interval: 'month',
    interval_count: 3,
    metadata: { plan_type: 'plus_quarterly' }
  },
  {
    name: 'Plano PLUS (Anual)',
    description: 'Acesso às análises fundamentadas e notícias - Anual.',
    price: 39960, // R$ 399,60 (R$ 33,30/mês)
    interval: 'year',
    metadata: { plan_type: 'plus_annual' }
  },
  // PRO
  {
    name: 'Plano PRO (Mensal)',
    description: 'Radar Institucional, Análises e Notícias - Mensal.',
    price: 10990, // R$ 109,90
    interval: 'month',
    metadata: { plan_type: 'pro' }
  },
  {
    name: 'Plano PRO (Trimestral)',
    description: 'Radar Institucional, Análises e Notícias - Cobrado a cada 3 meses.',
    price: 26970, // R$ 269,70 (R$ 89,90/mês)
    interval: 'month',
    interval_count: 3,
    metadata: { plan_type: 'pro_quarterly' }
  },
  {
    name: 'Plano PRO (Anual)',
    description: 'Radar Institucional, Análises e Notícias - Anual.',
    price: 89880, // R$ 898,80 (R$ 74,90/mês)
    interval: 'year',
    metadata: { plan_type: 'pro_annual' }
  },
  // ULTRA
  {
    name: 'Plano ULTRA (Mensal)',
    description: 'Acesso total. Radar ilimitado e Bot de Execução - Mensal.',
    price: 29790, // R$ 297,90
    interval: 'month',
    metadata: { plan_type: 'ultra' }
  },
  {
    name: 'Plano ULTRA (Trimestral)',
    description: 'Acesso total. Radar ilimitado e Bot de Execução - Cobrado a cada 3 meses.',
    price: 72990, // R$ 729,90 (R$ 243,30/mês)
    interval: 'month',
    interval_count: 3,
    metadata: { plan_type: 'ultra_quarterly' }
  },
  {
    name: 'Plano ULTRA (Anual)',
    description: 'Acesso total. Radar ilimitado e Bot de Execução - Anual.',
    price: 249960, // R$ 2.499,60 (R$ 208,30/mês)
    interval: 'year',
    metadata: { plan_type: 'ultra_annual' }
  },
  // CREDITS
  {
    name: 'Spark Credits (100x)',
    description: '100 Créditos avulsos',
    price: 2500, // R$ 25,00
    interval: null,
    metadata: { credit_amount: 100, type: 'credits_100' }
  },
  {
    name: 'Spark Credits (300x)',
    description: '300 Créditos avulsos',
    price: 6500, // R$ 65,00
    interval: null,
    metadata: { credit_amount: 300, type: 'credits_300' }
  },
  {
    name: 'Spark Credits (500x)',
    description: '500 Créditos avulsos',
    price: 9500, // R$ 95,00
    interval: null,
    metadata: { credit_amount: 500, type: 'credits_500' }
  },
  {
    name: 'Spark Credits (1500x)',
    description: '1500 Créditos avulsos',
    price: 25000, // R$ 250,00
    interval: null,
    metadata: { credit_amount: 1500, type: 'credits_1500' }
  }
];

async function setup() {
  console.log("Iniciando configuração automática do Stripe...");
  const configObj = {};

  try {
    for (const prod of PRODUCTS) {
      console.log(`\nCriando produto: ${prod.name}...`);
      const stripeProduct = await stripe.products.create({
        name: prod.name,
        description: prod.description,
        metadata: prod.metadata,
      });

      const priceParams = {
        product: stripeProduct.id,
        unit_amount: prod.price,
        currency: 'brl',
      };

      if (prod.interval) {
        priceParams.recurring = { interval: prod.interval };
        if (prod.interval_count) {
          priceParams.recurring.interval_count = prod.interval_count;
        }
      }

      const stripePrice = await stripe.prices.create(priceParams);
      console.log(`✅ Sucesso! Price ID: ${stripePrice.id}`);

      if (prod.metadata.plan_type) {
        configObj[`STRIPE_PRICE_${prod.metadata.plan_type.toUpperCase()}`] = stripePrice.id;
      } else if (prod.metadata.type) {
        configObj[`STRIPE_PRICE_${prod.metadata.type.toUpperCase()}`] = stripePrice.id;
      }
    }

    console.log("\n=============================================");
    console.log("🎉 TODOS OS PRODUTOS CRIADOS COM SUCESSO! 🎉");
    console.log("=============================================\n");
    console.log("Adicione as seguintes linhas no seu arquivo .env:\n");
    
    for (const [key, value] of Object.entries(configObj)) {
      console.log(`${key}=${value}`);
    }

    console.log("\n(Você também pode copiar isso diretamente para o .env)");

  } catch (err) {
    console.error("Erro ao configurar Stripe:", err.message);
  }
}

setup();
