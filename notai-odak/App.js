import React, { useRef, useState } from 'react';
import { View, useColorScheme, Vibration, Alert } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { WebView } from 'react-native-webview';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import html from './assets/html';

function Main() {
  const ins = useSafeAreaInsets();
  const dark = useColorScheme() === 'dark';
  const web = useRef(null);
  // Uygulama içinden seçilen tema renkleri (üst/alt çubuklar da aynı renge boyanır)
  const [renk, setRenk] = useState(null);
  const send = (d) => web.current && web.current.injectJavaScript('window.__mic&&window.__mic(' + JSON.stringify(d) + ');true;');

  useSpeechRecognitionEvent('start', () => send({ state: true }));
  useSpeechRecognitionEvent('end', () => send({ state: false }));
  useSpeechRecognitionEvent('result', (e) => {
    const t = e.results && e.results[0] && e.results[0].transcript;
    if (!t) return;
    e.isFinal ? send({ final: t }) : send({ interim: t });
  });
  useSpeechRecognitionEvent('error', (e) => send({ state: false, error: 'Mikrofon hatası: ' + (e.message || e.error) }));

  const onMessage = async (e) => {
    try {
      const m = JSON.parse(e.nativeEvent.data);
      if (m.type === 'vibrate') Vibration.vibrate(500);
      if (m.type === 'theme') { setRenk({ top: m.top, bottom: m.bottom, bg: m.bg }); return; }
      if (m.type === 'mic') {
        if (m.on) {
          const p = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
          if (!p.granted) { send({ state: false, error: 'Mikrofon izni verilmedi.' }); return; }
          ExpoSpeechRecognitionModule.start({ lang: 'tr-TR', interimResults: true, continuous: true });
        } else {
          ExpoSpeechRecognitionModule.stop();
        }
      }
      if (m.type === 'pdf') {
        const uri = FileSystem.cacheDirectory + m.name;
        await FileSystem.writeAsStringAsync(uri, m.b64, { encoding: FileSystem.EncodingType.Base64 });
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'PDF\'i kaydet / paylaş' });
        } else {
          Alert.alert('PDF hazır', uri);
        }
      }
    } catch (err) {
      Alert.alert('Hata', String(err));
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: renk ? renk.top : '#5b5bf0', paddingTop: ins.top }}>
      <StatusBar style="light" />
      <WebView
        ref={web}
        originWhitelist={['*']}
        source={{ html, baseUrl: 'https://notai.local' }}
        onMessage={onMessage}
        javaScriptEnabled
        domStorageEnabled
        injectedJavaScriptBeforeContentLoaded={`document.documentElement.setAttribute('data-theme','${dark ? 'dark' : 'light'}');true;`}
        style={{ flex: 1, backgroundColor: renk ? renk.bg : (dark ? '#0f1117' : '#f4f5fb') }}
      />
      <View style={{ height: ins.bottom, backgroundColor: renk ? renk.bottom : (dark ? '#181b25' : '#ffffff') }} />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}
