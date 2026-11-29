package com.familybudget.app;

import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyInfo;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Encrypts the app's saved data with an AES-256-GCM key that is created inside the Android Keystore.
 * The key cannot be exported: the app can only ask the Keystore to encrypt or decrypt with it, so a copy
 * of the app's files (backup, rooted file copy) cannot be read on another device.
 */
@CapacitorPlugin(name = "SecureKey")
public class SecureKeyPlugin extends Plugin {
    private static final String ALIAS = "family_budget_data_v1";
    private static final String STORE = "AndroidKeyStore";

    private static synchronized SecretKey key() throws Exception {
        KeyStore ks = KeyStore.getInstance(STORE);
        ks.load(null);
        if (ks.containsAlias(ALIAS)) return (SecretKey) ks.getKey(ALIAS, null);
        KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
        gen.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setRandomizedEncryptionRequired(true)
                .build());
        return gen.generateKey();
    }

    @PluginMethod
    public void info(PluginCall call) {
        try {
            SecretKey k = key();
            boolean hardware = false;
            String level = "unknown";
            try {
                KeyInfo ki = (KeyInfo) SecretKeyFactory.getInstance(k.getAlgorithm(), STORE).getKeySpec(k, KeyInfo.class);
                if (Build.VERSION.SDK_INT >= 31) {
                    int s = ki.getSecurityLevel();
                    hardware = s != KeyProperties.SECURITY_LEVEL_SOFTWARE;
                    level = s == KeyProperties.SECURITY_LEVEL_STRONGBOX ? "strongbox" : hardware ? "tee" : "software";
                } else {
                    hardware = ki.isInsideSecureHardware();
                    level = hardware ? "tee" : "software";
                }
            } catch (Exception ignored) { }
            JSObject r = new JSObject();
            r.put("alias", ALIAS);
            r.put("algorithm", "AES-256-GCM");
            r.put("hardware", hardware);
            r.put("level", level);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Keystore unavailable: " + e.getMessage());
        }
    }

    @PluginMethod
    public void encrypt(PluginCall call) {
        String data = call.getString("data");
        if (data == null) { call.reject("No data"); return; }
        try {
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, key());
            byte[] ct = c.doFinal(data.getBytes(StandardCharsets.UTF_8));
            JSObject r = new JSObject();
            r.put("data", Base64.encodeToString(c.getIV(), Base64.NO_WRAP) + "." + Base64.encodeToString(ct, Base64.NO_WRAP));
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Encrypt failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void decrypt(PluginCall call) {
        String data = call.getString("data");
        if (data == null || data.indexOf('.') < 0) { call.reject("Bad data"); return; }
        try {
            String[] parts = data.split("\\.", 2);
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
            JSObject r = new JSObject();
            r.put("data", new String(c.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), StandardCharsets.UTF_8));
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Decrypt failed: " + e.getMessage());
        }
    }
}
