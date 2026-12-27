const crypto = require('crypto');
const User = require('../models/User');
const Playbook = require('../models/Playbook');
const Goal = require('../models/Goal');
const Trade = require('../models/Trade');
const { ensureDemoAccount1000Trades } = require('./demoTradeGenerator');
const { buildHandleOrClauses, buildEmailOrClauses } = require('./userLookup');

const seedDemoData = async () => {
  const configuredAdminPin = /^\d{4}$/.test(String(process.env.ADMIN_SECURITY_PIN || '').trim())
    ? String(process.env.ADMIN_SECURITY_PIN).trim()
    : '';
  const configuredDemoPin = /^\d{4}$/.test(String(process.env.DEMO_SECURITY_PIN || '').trim())
    ? String(process.env.DEMO_SECURITY_PIN).trim()
    : '';

  // SEC-04 Hardening: In production, skip mock credentials seeding, but ensure admin identity & email stay synchronized
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_PROD_SEED !== 'true') {
    try {
      const adminEmail = process.env.ADMIN_EMAIL || 'sumantd9458@gmail.com';
      const adminUser = await User.findOne({
        $or: [
          ...buildHandleOrClauses('@sumansingh9458'),
          { role: 'admin' },
          ...buildEmailOrClauses('sumantd9458@gmail.com'),
          ...buildEmailOrClauses('sumansingh9458@tradejourn.com'),
          ...buildEmailOrClauses('suman9458@tradejourn.com'),
          ...buildEmailOrClauses(adminEmail)
        ]
      }).select('+password +securityPin');
      if (adminUser) {
        let changed = false;
        if (adminUser.email !== adminEmail) {
          adminUser.email = adminEmail;
          changed = true;
        }
        if (adminUser.role !== 'admin') {
          adminUser.role = 'admin';
          changed = true;
        }
        if (adminUser.userId !== '@sumansingh9458') {
          adminUser.userId = '@sumansingh9458';
          changed = true;
        }
        if (!adminUser.securityPin && configuredAdminPin) {
          adminUser.securityPin = configuredAdminPin;
          changed = true;
        }
        if (process.env.ADMIN_PASSWORD || process.env.ADMIN_SEED_PASSWORD) {
          const expectedPass = process.env.ADMIN_PASSWORD || process.env.ADMIN_SEED_PASSWORD;
          const passMatch = await adminUser.comparePassword(expectedPass).catch(() => false);
          if (!passMatch) {
            adminUser.password = expectedPass;
            changed = true;
            console.log('🔑 Synced production admin password to configured ADMIN_PASSWORD.');
          }
        }
        if (changed) {
          await adminUser.save();
          console.log('✅ Production Admin account synchronized.');
        }
      }
      // Sync existing read-only demo sample trades (never touches user/admin credentials)
      const existingDemo = await User.findOne({
        $or: buildEmailOrClauses('protrader@tradejourn.com')
      }).select('_id');
      if (existingDemo) {
        const seeded = await ensureDemoAccount1000Trades(existingDemo._id);
        if (seeded && seeded.length) {
          console.log(`✅ Production demo sample refreshed (${seeded.length} trades).`);
        }
      }
    } catch (prodErr) {
      console.warn('Production admin email sync warning:', prodErr.message);
    }
    console.log('🔒 Production mode: automatic credential seeding is disabled for security.');
    return;
  }

  try {
    // 1. Seed or Ensure Single Authoritative Admin User
    const adminUserId = '@sumansingh9458';
    const adminEmail = process.env.ADMIN_EMAIL || 'sumantd9458@gmail.com';
    const adminName = 'Suman Singh (Admin)';
    const adminPassword = process.env.ADMIN_PASSWORD || process.env.ADMIN_SEED_PASSWORD || 'Skumar9458@';

    let adminUser = await User.findOne({
      $or: [
        ...buildHandleOrClauses('@sumansingh9458'),
        ...buildHandleOrClauses('@suman9458'),
        ...buildEmailOrClauses('sumantd9458@gmail.com'),
        ...buildEmailOrClauses('sumansingh9458@tradejourn.com'),
        ...buildEmailOrClauses('suman9458@tradejourn.com'),
        ...buildEmailOrClauses(adminEmail),
        { role: 'admin' }
      ]
    }).select('+password +securityPin');

    if (!adminUser) {
      adminUser = await User.create({
        name: adminName,
        userId: adminUserId,
        dob: '1998-05-15',
        tradingExperience: 'Expert',
        email: adminEmail,
        password: adminPassword,
        securityPin: configuredAdminPin,
        role: 'admin'
      });
      await Playbook.create({ userId: adminUser._id });
      await Goal.create({ userId: adminUser._id });
      console.log('✅ Created Admin user.');
    } else {
      let needsSave = false;
      if (adminUser.role !== 'admin') {
        adminUser.role = 'admin';
        needsSave = true;
      }
      if (adminUser.userId !== adminUserId) {
        adminUser.userId = adminUserId;
        needsSave = true;
      }
      if (adminUser.email !== adminEmail) {
        adminUser.email = adminEmail;
        needsSave = true;
      }
      if (adminUser.name === 'Suman Sharma (Admin)' || adminUser.name === 'Suman Kumar (Admin)') {
        adminUser.name = adminName;
        needsSave = true;
      }
      if (!adminUser.securityPin && configuredAdminPin) {
        adminUser.securityPin = configuredAdminPin;
        needsSave = true;
      }
      // Ensure admin password matches configured password so admin is never locked out
      const passMatches = await adminUser.comparePassword(adminPassword).catch(() => false);
      if (!passMatches) {
        adminUser.password = adminPassword;
        needsSave = true;
        console.log('🔑 Synced admin password to configured admin password.');
      }
      if (needsSave) {
        await adminUser.save();
      }
      console.log('✅ Admin account verified with admin privileges.');
    }

    // 1b. Purge any duplicate legacy accounts to guarantee strictly ONE admin exists
    await User.deleteMany({
      _id: { $ne: adminUser._id },
      $or: [
        ...buildHandleOrClauses('@suman9458'),
        ...buildEmailOrClauses('suman9458@tradejourn.com'),
        ...buildEmailOrClauses('sumansingh9458@tradejourn.com')
      ]
    });

    // 2. Seed Demo User
    const demoEmail = 'protrader@tradejourn.com';
    const demoPassword = process.env.DEMO_SEED_PASSWORD || 'Password123!';
    let user = await User.findOne({
      $or: buildEmailOrClauses(demoEmail)
    }).select('+securityPin');

    if (!user) {
      user = await User.create({
        name: 'Pro Trader (Demo)',
        userId: '@protrader',
        dob: '1996-01-15',
        tradingExperience: 'Expert',
        email: demoEmail,
        password: demoPassword,
        securityPin: configuredDemoPin,
        role: 'demo'
      });
      await Playbook.create({ userId: user._id });
      await Goal.create({ userId: user._id });
    } else {
      let needsDemoSave = false;
      if (user.role !== 'demo') {
        user.role = 'demo';
        needsDemoSave = true;
      }
      if (!user.securityPin && configuredDemoPin) {
        user.securityPin = configuredDemoPin;
        needsDemoSave = true;
      }
      if (needsDemoSave) {
        await user.save();
      }
    }

    if (user) {
      const seeded = await ensureDemoAccount1000Trades(user._id);
      if (seeded && seeded.length) {
        console.log(`✅ Demo account trades refreshed (${seeded.length} sample trades).`);
      }
    }

    // 3. Seed or Ensure MT5 Account for Desktop Connector Sync
    const MT5Account = require('../models/MT5Account');
    const crypto = require('crypto');
    const defaultApiKeyId = 'mt5_key_' + crypto.randomBytes(8).toString('hex');
    const defaultApiKeyHash = crypto.randomBytes(32).toString('hex');

    const targetUser = adminUser || user;
    let mt5Account = await MT5Account.findOne({ userId: targetUser?._id, isActive: true });

    if (!mt5Account && targetUser) {
      mt5Account = await MT5Account.create({
        userId: targetUser._id,
        serverName: 'Exness-MT5Trial7',
        login: 434413217,
        accountName: 'Exness MT5 Real/Trial',
        tradeMode: 'demo',
        currency: 'USD',
        leverage: 1000,
        balance: 10000,
        equity: 10000,
        status: 'standby',
        connectionMethod: 'vps',
        apiKeyId: defaultApiKeyId,
        apiKeyHash: defaultApiKeyHash,
        isActive: true
      });
      console.log('✅ Created default MT5 connector account in database.');
    } else if (mt5Account && targetUser) {
      // Restore ownership to primary admin/target user in case it was incorrectly re-assigned
      mt5Account.userId = targetUser._id;
      if (!mt5Account.apiKeyHash) {
        mt5Account.apiKeyHash = defaultApiKeyHash;
      }
      await mt5Account.save();
    }
  } catch (err) {
    console.error('Error during demo/admin user setup:', err.message);
  }
};

module.exports = { seedDemoData };
