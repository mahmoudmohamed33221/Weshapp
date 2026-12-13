package com.mgaper.weshapp;

import android.Manifest;
import android.database.Cursor;
import android.provider.ContactsContract;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/**
 * قراءة جهات الاتصال من التليفون (للشاشة اللي زي واتساب في "محادثة جديدة").
 * JS: Capacitor.Plugins.WsContacts.getContacts()  ->  { contacts: [ { name, numbers: [ ... ] } ] }
 * الأرقام بتفضل على التليفون ومبتتبعتش لأي سيرفر؛ التطبيق بس بيسأل Firestore "الرقم ده مسجّل؟".
 */
@CapacitorPlugin(
    name = "WsContacts",
    permissions = { @Permission(strings = { Manifest.permission.READ_CONTACTS }, alias = "contacts") }
)
public class WsContactsPlugin extends Plugin {

    @PluginMethod
    public void getContacts(PluginCall call) {
        if (getPermissionState("contacts") != PermissionState.GRANTED) {
            requestPermissionForAlias("contacts", call, "contactsPermResult");
            return;
        }
        load(call);
    }

    @PermissionCallback
    private void contactsPermResult(PluginCall call) {
        if (getPermissionState("contacts") == PermissionState.GRANTED) load(call);
        else call.reject("permission denied", "denied");
    }

    private void load(final PluginCall call) {
        getBridge().execute(new Runnable() {
            @Override public void run() {
                Cursor c = null;
                try {
                    Map<Long, JSObject> byId = new LinkedHashMap<>();
                    Map<Long, JSArray> nums = new HashMap<>();
                    Map<Long, Set<String>> seen = new HashMap<>();
                    c = getContext().getContentResolver().query(
                        ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                        new String[] {
                            ContactsContract.CommonDataKinds.Phone.CONTACT_ID,
                            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                            ContactsContract.CommonDataKinds.Phone.NUMBER
                        },
                        null, null,
                        ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " COLLATE LOCALIZED ASC");
                    if (c != null) {
                        while (c.moveToNext()) {
                            long id = c.getLong(0);
                            String name = c.getString(1), number = c.getString(2);
                            if (number == null || number.trim().isEmpty()) continue;
                            JSObject o = byId.get(id);
                            if (o == null) {
                                o = new JSObject();
                                o.put("name", name == null ? "" : name);
                                JSArray na = new JSArray();
                                o.put("numbers", na);
                                byId.put(id, o);
                                nums.put(id, na);
                                seen.put(id, new HashSet<String>());
                            }
                            String key = number.replaceAll("[^0-9+]", "");
                            if (seen.get(id).add(key)) nums.get(id).put(number);
                        }
                    }
                    JSArray arr = new JSArray();
                    for (JSObject o : byId.values()) arr.put(o);
                    JSObject ret = new JSObject();
                    ret.put("contacts", arr);
                    call.resolve(ret);
                } catch (Throwable t) {
                    call.reject("failed: " + t.getMessage(), "failed");
                } finally {
                    if (c != null) try { c.close(); } catch (Throwable ignored) { }
                }
            }
        });
    }
}
